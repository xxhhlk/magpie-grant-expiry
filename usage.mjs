// Pure helpers for the DeepSeek granted-balance plugin. Kept out of the
// plugin entry so tests can import them without magpie loading this module
// as an extra plugin function.

const BEIJING_OFFSET = "+08:00"
const BARE_DATETIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/
const BARE_DATE = /^\d{4}-\d{2}-\d{2}$/

/** Unix ms of the grant's lapse, or null when it was not configured. */
export function expiryOf(options, auth) {
  const raw =
    (typeof options?.grantedExpiresAt === "string" && options.grantedExpiresAt.trim()) ||
    (typeof auth?.metadata?.grantedExpiresAt === "string" && auth.metadata.grantedExpiresAt.trim()) ||
    (typeof process.env.DEEPSEEK_GRANT_EXPIRES_AT === "string" &&
      process.env.DEEPSEEK_GRANT_EXPIRES_AT.trim()) ||
    ""
  if (!raw) return null

  let text = raw
  if (BARE_DATETIME.test(raw)) text = raw.replace(" ", "T") + BEIJING_OFFSET
  else if (BARE_DATE.test(raw)) text = raw + "T23:59:59" + BEIJING_OFFSET

  const ms = Date.parse(text)
  return Number.isFinite(ms) ? ms : null
}

function money(n) {
  return `¥${n.toFixed(2)}`
}

/**
 * A live grant reports runsOutAt, which magpie maps to a QuotaWindow and
 * exposes to the JS strategy as seat.soon (tier 2 of cn-ai/daily-expiry).
 *
 * Once the grant is spent or lapsed the seat must leave tier 2. Returning
 * windows: [] is not safe: used=0 with no soon makes it a free seat and
 * promotes it to tier 1. A plain balance window with used=1 keeps it in
 * tier 3 as a fallback instead.
 */
export function buildUsage({ granted, topped, expiresAt, now }) {
  const alive = granted > 0 && Number.isFinite(expiresAt) && expiresAt > now

  if (!alive) {
    return {
      plan: "按量付费",
      balance: money(topped),
      windows: [
        {
          name: "充值余额",
          used: 1,
          balance: topped,
          unit: "CNY",
          display: `${money(topped)} 充值余额`,
        },
      ],
    }
  }

  const iso = new Date(expiresAt).toISOString()
  return {
    plan: "赠送余额",
    balance: `${money(granted)} 赠金 + ${money(topped)} 充值`,
    windows: [
      {
        name: "赠送余额",
        used: 0,
        runsOutAt: iso,
        runsOut: granted,
        balance: granted,
        unit: "CNY",
        display: `${money(granted)} 赠金 · ${iso} 到期`,
      },
    ],
  }
}
