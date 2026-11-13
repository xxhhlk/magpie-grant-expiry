import test from "node:test"
import assert from "node:assert/strict"
import { buildScnetUsage, localKey, scnetExpiryOf } from "../scnet.mjs"

const NOW = Date.parse("2026-11-13T21:26:28+08:00")
const EXPIRY = Date.parse("2026-12-13T23:59:59+08:00")

test("bare Beijing datetime parses to the right instant", () => {
  assert.equal(scnetExpiryOf({ scnetExpiresAt: "2026-12-13 23:59:59" }, {}), EXPIRY)
})

test("full ISO string is used as-is", () => {
  assert.equal(scnetExpiryOf({ scnetExpiresAt: "2026-12-13T23:59:59+08:00" }, {}), EXPIRY)
})

test("bare date means end of that Beijing day", () => {
  assert.equal(scnetExpiryOf({ scnetExpiresAt: "2026-12-13" }, {}), Date.parse("2026-12-13T23:59:59+08:00"))
})

test("auth metadata and environment are valid fallbacks", () => {
  assert.equal(scnetExpiryOf({}, { metadata: { scnetExpiresAt: "2026-12-13 23:59:59" } }), EXPIRY)
  process.env.SCNET_EXPIRES_AT = "2026-12-13 23:59:59"
  assert.equal(scnetExpiryOf({}, {}), EXPIRY)
  delete process.env.SCNET_EXPIRES_AT
})

test("missing or invalid expiry yields null", () => {
  assert.equal(scnetExpiryOf({}, {}), null)
  assert.equal(scnetExpiryOf({ scnetExpiresAt: "not-a-date" }, {}), null)
})

test("deepseek option key does not leak into scnet", () => {
  assert.equal(scnetExpiryOf({ grantedExpiresAt: "2026-11-15 18:33:13" }, {}), null)
})

test("a live plan reports a dated window in tier 2 shape", () => {
  const u = buildScnetUsage({ expiresAt: EXPIRY, now: NOW })
  assert.equal(u.windows.length, 1)
  assert.equal(u.windows[0].used, 0)
  assert.equal(u.windows[0].runsOutAt, new Date(EXPIRY).toISOString())
  assert.equal(u.windows[0].unit, "credits")
})

test("a lapsed plan falls back without becoming a free seat", () => {
  const u = buildScnetUsage({ expiresAt: EXPIRY, now: EXPIRY + 1000 })
  assert.equal(u.windows[0].runsOutAt, undefined)
  assert.equal(u.windows[0].used, 1)
})

test("no expiry configured falls back rather than inventing a date", () => {
  const u = buildScnetUsage({ expiresAt: null, now: NOW })
  assert.equal(u.windows[0].runsOutAt, undefined)
  assert.equal(u.windows[0].used, 1)
})

test("localKey reads the scnet custom provider key without leaking it", () => {
  const key = localKey("scnet")
  assert.equal(typeof key, "string")
  assert.ok(key.length > 0)
  assert.equal(localKey("not-a-provider"), "")
})
