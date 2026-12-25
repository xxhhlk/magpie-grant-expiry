# magpie-grant-expiry

<!-- no-claude-badge:start -->
[![Anthropic Claude: Opted Out](https://img.shields.io/badge/Anthropic_Claude-Opted_Out-dc2626.svg)](./CLAUDE.md)
<!-- no-claude-badge:end -->

为 [Magpie](https://usemagpie.ai/) 提供带有效期的 DeepSeek 赠金与 SCNet 活动套餐渠道，配合 `cn-ai/daily-expiry` 路由策略，使即将到期的额度有机会优先使用，避免在仍有活动额度时过早消耗普通充值余额。

## 支持的渠道

| 渠道 ID | 名称 | 额度来源 | 模型 ID |
| --- | --- | --- | --- |
| `deepseek-grant` | DeepSeek 赠金 | DeepSeek 官方余额接口返回赠金和充值余额；到期时间手动设置 | `deepseek-flash` |
| `scnet-grant` | SCNet 活动套餐 | 活动套餐到期时间手动设置，不查询实际余额 | `DeepSeek-V4.1-Flash-1017-Event` |

## 安装与使用

在已安装 Magpie 的环境中，先在 Magpie 配置好你自己的 DeepSeek（渠道 ID 为 `deepseek`）或 SCNet（自定义渠道 ID 为 `scnet`）API Key，然后安装插件：

```sh
magpie plugin add xxhhlk/magpie-grant-expiry
```

插件会新增上述两个独立渠道。按需登录（只需要其中一个渠道时，可跳过另一个）：

```sh
magpie plugin login deepseek-grant
magpie plugin login scnet-grant
```

登录会复用 Magpie 本地已配置的对应渠道 API Key，无需将 Key 写入插件选项，也无需在公开 issue 中提供凭据。

### 配置额度到期时间

在 Magpie 的 Plugins → Installed 中打开本插件的 Options，填入实际活动到期时间。也可以使用 CLI：

```sh
magpie plugin options magpie-grant-expiry '{"grantedExpiresAt":"2027-01-15 18:00:00","scnetExpiresAt":"2027-01-31"}'
```

以上日期仅为示例，请替换为你账户显示的真实日期。两个字段可以分别配置。

| 配置项 | 作用 | 备用环境变量 |
| --- | --- | --- |
| `grantedExpiresAt` | DeepSeek 赠金到期时间 | `DEEPSEEK_GRANT_EXPIRES_AT` |
| `scnetExpiresAt` | SCNet 活动套餐到期时间 | `SCNET_EXPIRES_AT` |

每个渠道按插件选项、对应账号的 `auth.metadata`、环境变量的顺序读取第一个非空值。时间支持以下格式：

- `2027-01-15 18:00:00`：按北京时间（UTC+08:00）解析。
- `2027-01-15`：按北京时间该日 23:59:59 解析。
- `2027-01-15T18:00:00+08:00`：按带时区的 ISO 8601 时间解析。

没有配置到期时间，或选中的时间格式无效时，插件不会凭空生成一个有效期。

### 查看状态

```sh
magpie plugin
magpie quota
```

在 Magpie 中将需要的渠道加入使用 `cn-ai/daily-expiry` 策略的路由组，具体路由组设置见 [Magpie 插件文档](https://usemagpie.ai/docs/plugins)。

## 额度与路由行为

- **DeepSeek**：通过官方余额接口读取赠金与充值余额。只有赠金大于 0 且有效期未结束时，才上报带 `runsOutAt` 的赠金额度窗口；赠金用完、过期或到期时间未知时，退回普通充值余额窗口。
- **SCNet**：没有可用的实际余额接口。活动有效期内上报带到期时间的额度窗口，过期或未填写有效期时上报已到期状态，不虚构剩余额度。
- 两个渠道在额度过期后都不会继续以未到期的活动窗口参与优先路由，避免被错误识别为长期免费渠道。

> 本插件只提供额度窗口与到期信息，不负责领取赠金、修改供应商套餐或阻止计费。过期后的渠道仍可能按路由配置被选为后备渠道，实际用量和费用以供应商为准。

## 本地开发

```sh
git clone https://github.com/xxhhlk/magpie-grant-expiry.git
cd magpie-grant-expiry
npm test
```

使用支持 Node.js 内置测试运行器的 Node.js 版本。额度计算与日期解析测试为本地逻辑测试；SCNet 的 `localKey` 测试依赖本地 Magpie 已配置 `scnet` 渠道。

### 文件结构

- `index.mjs`：两个 Magpie Provider 插件入口、认证及额度查询。
- `usage.mjs`：DeepSeek 赠金的有效期和额度窗口计算。
- `scnet.mjs`：SCNet 活动套餐的有效期和额度窗口计算。
- `test/`：日期解析、额度窗口和配置读取测试。

## 许可证

[MITNC-1.0（MIT + NO CLAUDE）](LICENSE)。
