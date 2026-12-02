/**
 * 真事记账的纯逻辑：判成败、抠短错、把一段事说成人话。
 *
 * 跟宿主无关，全是纯函数，能单测。index.js 只负责挂钩子。
 */

/** 最多留多少条。太多就是噪声。 */
export const DEFAULT_KEEP = 24

/** 只描述最近这么长时间内的事。 */
export const DEFAULT_WINDOW_MIN = 180

/**
 * 一轮最多塞几次。
 *
 * 不设这道闸，`agent/pre-step` 每步都塞一条，攒几步上下文里全是「你办成
 * 了几件」。中文思考锚就是这么攒到 103 条的。
 */
export const DEFAULT_MAX_PER_TURN = 1

/**
 * 这次工具调用算不算失败。
 *
 * 口径跟 loop-guard 一致：宁可当成功，别误判。
 * 误判一次「失败」比漏报一次更糟 —— 她下一轮会莫名其妙地垂头丧气，
 * 而且是没有任何依据地垂。
 */
export function isFailure(result) {
  if (result === null || result === undefined) return false
  if (result.isError === true) return true
  if (result.ok === false) return true
  if (result.success === false) return true
  if (result.error !== null && result.error !== undefined) return true
  return false
}

/** 从工具结果里抠一句最短的错，别把整段报错塞进上下文。 */
export function shortError(result, max = 80) {
  const raw = result?.error ?? result?.message
  let text
  if (typeof raw === 'string') text = raw
  else if (raw !== null && raw !== undefined) text = JSON.stringify(raw)
  else if (result?.isError === true) text = '出错了'
  else text = ''
  const line = String(text)
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 0)
  return (line ?? '').slice(0, max)
}

/**
 * 把最近的事说成一句人话。
 *
 * 只给背景，不给「所以你现在应该怎样」。
 * 2026-11-25 的教训：提示词里写成清单，她就照着清单念出来。
 *
 * @param {Array<{at:number, ok:boolean, what:string, detail?:string}>} events
 * @param {number} now
 * @param {number} windowMin
 * @returns {string} 没有可说的就返回空串
 */
export function summarize(events, now, windowMin = DEFAULT_WINDOW_MIN) {
  const since = now - windowMin * 60 * 1000
  const recent = (Array.isArray(events) ? events : []).filter(
    (e) => e && typeof e.at === 'number' && e.at >= since,
  )
  if (recent.length === 0) return ''

  const done = recent.filter((e) => e.ok).length
  const failed = recent.filter((e) => !e.ok)
  const bits = []

  if (done > 0) bits.push(`办成了 ${done} 件`)
  if (failed.length > 0) {
    const last = failed[failed.length - 1]
    const times = failed.filter((f) => f.what === last.what).length
    const suffix = times > 1 ? `（${last.what} 这一个就卡了 ${times} 次）` : ''
    const detail = last.detail ? `，报的是「${last.detail}」` : ''
    bits.push(`卡住 ${failed.length} 次，最近一次是 ${last.what}${suffix}${detail}`)
  }

  if (bits.length === 0) return ''
  return `你手上刚才这些是真的：${bits.join('，')}。不用专门提，语气自然带出来就行。`
}
