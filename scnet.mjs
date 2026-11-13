// Pure helpers for the SCNet dated-plan provider. This file is not the
// plugin entry, so magpie never loads its exports as plugin factories.
import { readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const BEIJING_OFFSET = "+08:00"
const BARE_DATETIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/
const BARE_DATE = /^\d{4}-\d{2}-\d{2}$/

/** Unix ms of the plan's lapse, or null when it was not configured. */
export function scnetExpiryOf(options, auth) {
  const raw =
    (typeof options?.scnetExpiresAt === "string" && options.scnetExpiresAt.trim()) ||
    (typeof auth?.metadata?.scnetExpiresAt === "string" && auth.metadata.scnetExpiresAt.trim()) ||
    (typeof process.env.SCNET_EXPIRES_AT === "string" && process.env.SCNET_EXPIRES_AT.trim()) ||
    ""
  if (!raw) return null

  let text = raw
  if (BARE_DATETIME.test(raw)) text = raw.replace(" ", "T") + BEIJING_OFFSET
  else if (BARE_DATE.test(raw)) text = raw + "T23:59:59" + BEIJING_OFFSET

  const ms = Date.parse(text)
  return Number.isFinite(ms) ? ms : null
}

/** Reuse the key magpie already stores for a custom provider. */
export function localKey(sourceProvider) {
  try {
    const raw = readFileSync(join(homedir(), ".config", "magpie", "providers.json"), "utf8")
    const data = JSON.parse(raw)
    const list = Array.isArray(data?.providers) ? data.providers : []
    const found = list.find((p) => p && p.id === sourceProvider)
    const key = typeof found?.key === "string" ? found.key.trim() : ""
    return key.length > 0 ? key : ""
  } catch {
    return ""
  }
}

/**
 * A dated window with no vendor balance endpoint behind it.
 *
 * A live plan reports runsOutAt, which plugin_usage.go turns into a
 * QuotaWindow and gateway exposes as seat.soon (tier 2 of cn-ai/daily-expiry).
 * Once it lapses the seat must leave tier 2. Returning windows: [] is not
 * safe: used=0 with no soon would make it a free seat and jump it to tier 1.
 */
export function buildScnetUsage({ expiresAt, now, name = "活动额度" }) {
  const alive = Number.isFinite(expiresAt) && expiresAt > now

  if (!alive) {
    return {
      plan: "SCNet 活动套餐（已到期）",
      windows: [
        { name, used: 1, unit: "credits", display: `${name} · 已到期` },
      ],
    }
  }

  const iso = new Date(expiresAt).toISOString()
  return {
    plan: "SCNet 活动套餐",
    windows: [
      {
        name,
        used: 0,
        runsOutAt: iso,
        unit: "credits",
        display: `${name} · ${iso} 到期`,
      },
    ],
  }
}
