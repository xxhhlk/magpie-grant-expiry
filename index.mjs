// Magpie provider plugins that expose dated quota windows, so
// cn-ai/daily-expiry can spend a channel's credit before it lapses.
//
// Two providers share this entry; magpie calls every exported function as a
// plugin factory, so this module exports exactly the two factories.
//
// DeepSeek: /user/balance reports how much granted credit is left but never
// when it lapses. Supply the date through the plugin's options.
// SCNet: a custom provider with no balance endpoint at all.
//
//   magpie plugin options <name> '{"grantedExpiresAt":"2026-11-15 18:33:13","scnetExpiresAt":"2026-12-13 23:59:59"}'
//
// Dates are also read from auth.metadata.<key> or from the
// DEEPSEEK_GRANT_EXPIRES_AT / SCNET_EXPIRES_AT environment variables.
// A bare "yyyy-mm-dd HH:mm:ss" is taken as Beijing local time; a full ISO
// string is used as-is.

import { readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { buildUsage, expiryOf } from "./usage.mjs"
import { buildScnetUsage, localKey, scnetExpiryOf } from "./scnet.mjs"

const PROVIDER_ID = "deepseek-grant"
const PROVIDER_NAME = "DeepSeek 赠金"
const BASE = "https://api.deepseek.com/v1"
const BALANCE_URL = "https://api.deepseek.com/user/balance"

const MODELS = {
  "deepseek-flash": {
    name: "DeepSeek-V4.1-Flash-1017",
    limit: { context: 1000000, output: 384000 },
    tool_call: true,
  },
}

// Reuse the key already stored for magpie's built-in `deepseek` provider, so
// signing in never has to move a credential through the conversation.
function localDeepSeekKey() {
  try {
    const raw = readFileSync(join(homedir(), ".config", "magpie", "providers.json"), "utf8")
    const data = JSON.parse(raw)
    const list = Array.isArray(data?.providers) ? data.providers : []
    const found = list.find((p) => p && p.id === "deepseek")
    const key = typeof found?.key === "string" ? found.key.trim() : ""
    return key.startsWith("sk-") ? key : ""
  } catch {
    return ""
  }
}

export const DeepSeekGrantPlugin = async (_input, options = {}) => ({
  config: async (cfg) => {
    cfg.provider ??= {}
    cfg.provider[PROVIDER_ID] ??= {
      name: PROVIDER_NAME,
      npm: "@ai-sdk/openai-compatible",
      api: BASE,
      models: { ...MODELS },
    }
  },

  auth: {
    provider: PROVIDER_ID,
    single: true,

    methods: [
      {
        type: "api",
        keyless: true,
        label: "复用 Magpie 内置 DeepSeek 渠道的 API key",
        authorize: async () => {
          const key = localDeepSeekKey()
          if (!key) {
            return {
              type: "failed",
              error: "未在 ~/.config/magpie/providers.json 找到内置 deepseek 渠道的 key。",
            }
          }
          return { type: "success", key }
        },
      },
    ],

    async loader(getAuth) {
      const auth = await getAuth()
      const key = (typeof auth?.key === "string" && auth.key) || localDeepSeekKey()
      return key ? { baseURL: BASE, apiKey: key } : {}
    },

    async usage(getAuth) {
      const auth = await getAuth()
      const key = (typeof auth?.key === "string" && auth.key) || localDeepSeekKey()
      if (!key) {
        return { error: "没有 DeepSeek API key，请重新登录", windows: [], signIn: "expired" }
      }

      const expiresAt = expiryOf(options, auth)
      let info
      try {
        const res = await fetch(BALANCE_URL, {
          headers: { authorization: `Bearer ${key}`, accept: "application/json" },
          signal: AbortSignal.timeout(10000),
        })
        if (!res.ok) {
          return {
            ...buildUsage({ granted: 0, topped: 0, expiresAt: 0, now: Date.now() }),
            error: `DeepSeek /user/balance 返回 ${res.status}`,
            signIn: "kept",
          }
        }
        const data = await res.json()
        const list = Array.isArray(data?.balance_infos) ? data.balance_infos : []
        info = list.find((b) => b?.currency === "CNY") ?? list[0] ?? {}
      } catch (e) {
        return {
          ...buildUsage({ granted: 0, topped: 0, expiresAt: 0, now: Date.now() }),
          error: e?.message ?? String(e),
          signIn: "kept",
        }
      }

      return {
        ...buildUsage({
          granted: Number(info.granted_balance) || 0,
          topped: Number(info.topped_up_balance) || 0,
          expiresAt,
          now: Date.now(),
        }),
        signIn: "kept",
      }
    },
  },
})

// ---- SCNet -----------------------------------------------------------------
// A custom channel magpie knows nothing about: no balance endpoint, no plan
// windows. The expiry has to be typed by the operator, just like the
// DeepSeek grant, and is reported as a dated window so the gateway sees it.

const SCNET_PROVIDER_ID = "scnet-grant"
const SCNET_SOURCE_ID = "scnet"
const SCNET_PROVIDER_NAME = "SCNet 活动套餐"
const SCNET_BASE = "https://api.scnet.cn/api/llm/v1"

const SCNET_MODELS = {
  "DeepSeek-V4.1-Flash-1017-Event": {
    name: "DeepSeek-V4.1-Flash-1017-Event",
    limit: { context: 1000000, output: 131072 },
    reasoning: true,
    tool_call: true,
    // Verified 2026-11-14: the endpoint reads images natively (a bare PNG came
    // back described correctly, prompt tokens 40 -> 221). Without this magpie
    // treats the model as text-only and routes the group's images through the
    // describing model instead.
    attachment: true,
    modalities: { input: ["text", "image"], output: ["text"] },
    variants: { low: {}, medium: {}, high: {}, xhigh: {} },
  },
}

export const ScnetGrantPlugin = async (_input, options = {}) => ({
  config: async (cfg) => {
    cfg.provider ??= {}
    cfg.provider[SCNET_PROVIDER_ID] ??= {
      name: SCNET_PROVIDER_NAME,
      npm: "@ai-sdk/openai-compatible",
      api: SCNET_BASE,
      models: { ...SCNET_MODELS },
    }
  },

  auth: {
    provider: SCNET_PROVIDER_ID,
    single: true,

    methods: [
      {
        type: "api",
        keyless: true,
        label: "复用 Magpie 中 scnet 自定义渠道的 API key",
        authorize: async () => {
          const key = localKey(SCNET_SOURCE_ID)
          if (!key) {
            return {
              type: "failed",
              error: "未在 ~/.config/magpie/providers.json 找到 scnet 渠道的 key。",
            }
          }
          return { type: "success", key }
        },
      },
    ],

    async loader(getAuth) {
      const auth = await getAuth()
      const key = (typeof auth?.key === "string" && auth.key) || localKey(SCNET_SOURCE_ID)
      return key ? { baseURL: SCNET_BASE, apiKey: key } : {}
    },

    async usage(getAuth) {
      const auth = await getAuth()
      const key = (typeof auth?.key === "string" && auth.key) || localKey(SCNET_SOURCE_ID)
      if (!key) {
        return { error: "没有 SCNet API key，请重新登录", windows: [], signIn: "expired" }
      }
      return {
        ...buildScnetUsage({
          expiresAt: scnetExpiryOf(options, auth),
          now: Date.now(),
        }),
        signIn: "kept",
      }
    },
  },
})
