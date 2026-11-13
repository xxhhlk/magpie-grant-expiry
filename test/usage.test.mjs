import test from "node:test"
import assert from "node:assert/strict"
import { buildUsage, expiryOf } from "../usage.mjs"

const NOW = Date.parse("2026-11-13T17:14:03+08:00")
const EXPIRY = Date.parse("2026-11-15T18:33:13+08:00")

test("bare Beijing datetime parses to the right instant", () => {
  assert.equal(expiryOf({ grantedExpiresAt: "2026-11-15 18:33:13" }, {}), EXPIRY)
})

test("full ISO string is used as-is", () => {
  assert.equal(expiryOf({ grantedExpiresAt: "2026-11-15T18:33:13+08:00" }, {}), EXPIRY)
})

test("bare date means end of that Beijing day", () => {
  assert.equal(expiryOf({ grantedExpiresAt: "2026-11-15" }, {}), Date.parse("2026-11-15T23:59:59+08:00"))
})

test("auth metadata and environment are valid fallbacks", () => {
  assert.equal(expiryOf({}, { metadata: { grantedExpiresAt: "2026-11-15 18:33:13" } }), EXPIRY)
  process.env.DEEPSEEK_GRANT_EXPIRES_AT = "2026-11-15 18:33:13"
  assert.equal(expiryOf({}, {}), EXPIRY)
  delete process.env.DEEPSEEK_GRANT_EXPIRES_AT
})

test("missing or invalid expiry yields null", () => {
  assert.equal(expiryOf({}, {}), null)
  assert.equal(expiryOf({ grantedExpiresAt: "not-a-date" }, {}), null)
})

test("a live grant reports a dated window in tier 2 shape", () => {
  const u = buildUsage({ granted: 2.31, topped: 0.75, expiresAt: EXPIRY, now: NOW })
  assert.equal(u.windows.length, 1)
  assert.equal(u.windows[0].used, 0)
  assert.equal(u.windows[0].runsOutAt, new Date(EXPIRY).toISOString())
  assert.equal(u.windows[0].runsOut, 2.31)
})

test("a spent grant falls back without becoming a free seat", () => {
  const u = buildUsage({ granted: 0, topped: 0.75, expiresAt: EXPIRY, now: NOW })
  assert.equal(u.windows[0].runsOutAt, undefined)
  assert.equal(u.windows[0].used, 1)
})

test("a lapsed grant falls back too", () => {
  const u = buildUsage({ granted: 2.31, topped: 0.75, expiresAt: EXPIRY, now: EXPIRY + 1000 })
  assert.equal(u.windows[0].runsOutAt, undefined)
  assert.equal(u.windows[0].used, 1)
})

test("no expiry configured falls back rather than inventing a date", () => {
  const u = buildUsage({ granted: 2.31, topped: 0.75, expiresAt: null, now: NOW })
  assert.equal(u.windows[0].runsOutAt, undefined)
})
