/**
 * 真事记账 —— 她手上真发生过什么，不是编出来的心情。
 *
 * ## 为什么是「记账」不是「情绪」
 *
 * 2026-11-27 使用者提的要求：「情绪改成跟着真事走（工具报错、任务办砸、
 * 被夸、事情办成），不再按关键词查表」。
 *
 * 查表那条路（yuanlife 的四根轴：说「烦」扣一点、说「累」扣一点）已经被
 * 外人点破过：那不是情绪，是规则映射。
 *
 * 但直接改情绪数值这条路走不通，两个硬理由：
 *
 * 1. `mood-state.json` 是 `dsh-onebot-companion` 的 QQ 通道在写的。这边再写
 *    一遍 = 同一个数被两个人扣。companion 的 mood-bridge 注释里已经写明：
 *    「两边都写 = 精力被两个人花」。
 * 2. 更根本的是：没人告诉她「这件事算好事还是坏事」。工具报错不一定坏
 *    （排查本来就该报错），任务办成也不一定好（可能是干了个不该干的活）。
 *
 * 所以这里做最底下一层：**只记事实，不判好坏、不改数值**。下一轮她自己
 * 看到「刚才那个命令卡了三次」，语气自然不一样 —— 这比给个数字让她猜要诚实。
 *
 * ## 不记什么
 *
 * 不记模型自己说的话。那会自我强化 —— yuanlife 上吃过这个亏：她把自己编的
 * 「中午还没吃」写进记忆，之后天天复述。
 */

import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  DEFAULT_KEEP,
  DEFAULT_MAX_PER_TURN,
  DEFAULT_WINDOW_MIN,
  isFailure,
  shortError,
  summarize,
} from './deeds.js'

export const name = 'dsh-deeds'
export const inject = []

const INJECT_KIND = 'dsh-deeds'

/** 默认落在 profile 的 var 目录下，跟别的东西分开。 */
function defaultFile() {
  const home = process.env.USERPROFILE || process.env.HOME || '.'
  return join(home, '.dsh', 'var', 'deeds.json')
}

function readState(file) {
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    if (!Array.isArray(raw?.events)) return { events: [] }
    // 坏条目直接丢，不能让一条半截记录把整份账废掉。
    const events = raw.events.filter(
      (e) => e && typeof e.at === 'number' && typeof e.what === 'string',
    )
    return { events }
  } catch {
    return { events: [] }
  }
}

function writeState(file, state) {
  try {
    mkdirSync(dirname(file), { recursive: true })
    // 先写临时文件再 rename：写到一半断电不会留下半截 JSON。
    const tmp = `${file}.tmp`
    writeFileSync(tmp, JSON.stringify(state), 'utf8')
    renameSync(tmp, file)
  } catch {
    /* 记账失败不影响说话，静默放过 */
  }
}

/**
 * 这条消息是不是他自己开口说的。
 *
 * 往 messages 里塞 role:'user' 的注入消息不止我一个（中文思考锚、时间、
 * runtime-context 等等），倒着扫的时候必须按 source.kind 认人，否则第一条
 * 锚就把人挡住了 —— voice-guard 上踩过这个坑。
 */
const INJECTED_KINDS = new Set([
  'think-zh-anchor',
  'time-context',
  'runtime-context',
  'skill-catalog',
  'agent-instructions',
  'dsh-mnemon',
  'loop-guard',
  'voice-guard',
  'dsh-deeds',
])

function isRealUserTurn(m) {
  if (!m || m.role !== 'user') return false
  const k = m?.source?.kind
  if (k === null || k === undefined) return true
  if (k === 'user') return true
  return !INJECTED_KINDS.has(k)
}

/**
 * 这一轮里已经塞过几次、上一次塞的是什么。
 *
 * 没有这道闸，`agent/pre-step` 每一步都会塞一条 —— 而塞进去的消息会跟着
 * 历史一起留下来（中文思考锚就是这么攒到 103 条的）。几步之后上下文里
 * 全是「你办成了几件」，真话被记账挤没了。
 */
function countInTurn(messages) {
  let n = 0
  let lastText = ''
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i]
    if (isRealUserTurn(m)) break
    if (m?.source?.kind !== INJECT_KIND) continue
    n += 1
    if (!lastText) {
      const part = Array.isArray(m.content) ? m.content.find((p) => p?.type === 'text') : null
      lastText = String(part?.text ?? '')
    }
  }
  return { n, lastText }
}

function buildNotice(text) {
  return {
    id: `${INJECT_KIND}-${Math.random().toString(36).slice(2)}`,
    role: 'user',
    content: [{ type: 'text', text }],
    source: { kind: INJECT_KIND, form: 'notice', summary: '你手上刚发生的事' },
  }
}

export function apply(ctx, config = {}) {
  const file = config.file || defaultFile()
  const keep = Number(config.keep) > 0 ? Number(config.keep) : DEFAULT_KEEP
  const windowMin =
    Number(config.windowMin) > 0 ? Number(config.windowMin) : DEFAULT_WINDOW_MIN
  const maxPerTurn =
    Number(config.maxPerTurn) >= 0 ? Number(config.maxPerTurn) : DEFAULT_MAX_PER_TURN
  const enabled = config.enabled !== false

  const note = (ok, what, detail) => {
    const state = readState(file)
    state.events.push({
      at: Date.now(),
      ok: Boolean(ok),
      what: String(what ?? '').slice(0, 60),
      ...(detail ? { detail } : {}),
    })
    if (state.events.length > keep) state.events = state.events.slice(-keep)
    writeState(file, state)
  }

  // ── 记账：每次工具结果回填成没成 ──
  if (enabled) {
    ctx.effect(() => {
      const off = ctx.on(
        'tools/post-execute',
        async (exec, result, next) => {
          const decision = await next()
          try {
            const toolName = String(exec?.name ?? '')
            if (!toolName) return decision
            if (isFailure(result)) note(false, toolName, shortError(result))
            else note(true, toolName)
          } catch (err) {
            ctx.logger?.warn?.(`[dsh-deeds] 记账出错：${err?.message ?? err}`)
          }
          return decision
        },
        { global: true },
      )
      return () => {
        try {
          off?.()
        } catch {
          /* 卸载失败不重要 */
        }
      }
    }, `${name}: post-execute`)
  }

  // ── 注入：把最近的真事告诉她 ──
  if (enabled) {
    ctx.effect(() => {
      const off = ctx.on(
        'agent/pre-step',
        async (payload, next) => {
          const decision = await next()
          if (decision === null || typeof decision !== 'object') return decision
          if (decision.kind === 'reject' || payload?.signal?.aborted) return decision
          if (!Array.isArray(decision.messages)) return decision

          try {
            const state = readState(file)
            const text = summarize(state.events, Date.now(), windowMin)
            if (!text) return decision

            // 一轮最多塞一次；而且内容跟这轮已塞过的一样就别再塞。
            const { n, lastText } = countInTurn(decision.messages)
            if (n >= maxPerTurn) return decision
            if (n > 0 && lastText === text) return decision

            return { ...decision, messages: [...decision.messages, buildNotice(text)] }
          } catch (err) {
            ctx.logger?.warn?.(`[dsh-deeds] 注入出错，放行：${err?.message ?? err}`)
            return decision
          }
        },
        { global: true, prepend: true },
      )
      return () => {
        try {
          off?.()
        } catch {
          /* 同上 */
        }
      }
    }, `${name}: pre-step`)
  }
}
