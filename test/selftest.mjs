/**
 * dsh-deeds 的自测。
 *
 * 跑法：node test/selftest.mjs
 *
 * 规矩跟别的插件一样：每条断言都得能变红。删掉 deeds.js 里对应的判断，
 * 会有用例挂掉；挂不掉的就说明那条断言是假的。
 */

import { isFailure, shortError, summarize, DEFAULT_WINDOW_MIN } from '../lib/deeds.js'

let pass = 0
let fail = 0
function ok(name, cond, extra = '') {
  if (cond) {
    pass += 1
  } else {
    fail += 1
    console.log(`✗ ${name}${extra ? `  ${extra}` : ''}`)
  }
}

// ── 判成败 ────────────────────────────────────────────────
// 口径：宁可当成功。误判一次失败，她下一轮会没有依据地垂头丧气。
ok('isError:true 算失败', isFailure({ isError: true }) === true)
ok('ok:false 算失败', isFailure({ ok: false }) === true)
ok('success:false 算失败', isFailure({ success: false }) === true)
ok('error 有值算失败', isFailure({ error: 'boom' }) === true)
ok('error:null 不算失败', isFailure({ error: null }) === false)
ok('空结果不算失败', isFailure({}) === false)
ok('null 不算失败', isFailure(null) === false)
ok('undefined 不算失败', isFailure(undefined) === false)
ok('正常结果不算失败', isFailure({ content: 'hello' }) === false)

// ── 抠短错 ────────────────────────────────────────────────
ok('字符串错误原样取', shortError({ error: 'ENOENT: no such file' }) === 'ENOENT: no such file')
ok('多行只取第一个非空行', shortError({ error: '\n\n第二行有内容\n第三行' }) === '第二行有内容')
ok('长错误截断到 80 字', shortError({ error: 'x'.repeat(200) }).length === 80)
ok('对象错误转 JSON', shortError({ error: { code: 42 } }) === '{"code":42}')
ok('isError 但没有正文时说「出错了」', shortError({ isError: true }) === '出错了')
ok('什么都没有返回空串', shortError({}) === '')

// ── 说成人话 ──────────────────────────────────────────────
const now = Date.UTC(2026, 10, 27, 2, 0, 0)

ok('没有事就不说话', summarize([], now) === '')
ok('全是旧事就不说话', summarize([{ at: now - 10 * 3600 * 1000, ok: true, what: 'bash' }], now) === '')
ok('null 也不炸', summarize(null, now) === '')
ok('坏条目跳过不炸', summarize([{ at: 'x' }, null, { at: now, ok: true, what: 'read' }], now).includes('办成了 1 件'))

const doneOnly = summarize([{ at: now, ok: true, what: 'read' }], now)
ok('办成要提「办成了」', doneOnly.includes('办成了 1 件'), doneOnly)
ok('办成时不该提卡住', !doneOnly.includes('卡住'), doneOnly)

const failedOnly = summarize(
  [{ at: now, ok: false, what: 'bash', detail: 'ENOENT' }],
  now,
)
ok('失败要提「卡住」', failedOnly.includes('卡住 1 次'), failedOnly)
ok('失败要带工具名', failedOnly.includes('bash'), failedOnly)
ok('失败要带短错', failedOnly.includes('ENOENT'), failedOnly)
ok('失败时不该提办成', !failedOnly.includes('办成了'), failedOnly)

const repeated = summarize(
  [
    { at: now - 1000, ok: false, what: 'bash', detail: 'boom' },
    { at: now - 500, ok: false, what: 'bash', detail: 'boom' },
    { at: now, ok: false, what: 'bash', detail: 'boom' },
  ],
  now,
)
ok('同一个工具连挂要报次数', repeated.includes('卡了 3 次'), repeated)

const mixed = summarize(
  [
    { at: now - 2000, ok: true, what: 'read' },
    { at: now - 1000, ok: true, what: 'glob' },
    { at: now, ok: false, what: 'bash', detail: 'ENOENT' },
  ],
  now,
)
ok('办成和卡住一起报', mixed.includes('办成了 2 件') && mixed.includes('卡住 1 次'), mixed)

// 只给背景，不给指令。写成清单她就会照着念（2026-11-25 的教训）。
ok('不许写成命令句', !/你应该|你需要|请/.test(mixed), mixed)
ok('要说清这是真的', mixed.includes('是真的'), mixed)

ok('窗口参数生效', summarize([{ at: now - 400 * 60 * 1000, ok: true, what: 'x' }], now, 60) === '')
ok('默认窗口是 180 分钟', DEFAULT_WINDOW_MIN === 180)

console.log(`${pass}/${pass + fail} pass, ${fail} fail`)
process.exit(fail === 0 ? 0 : 1)
