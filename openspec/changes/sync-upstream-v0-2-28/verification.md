# v0.2.28 同步与验证记录

日期：2026-12-07。用户授权：同步、保留定制、审查、提交并推送；不包含生产部署。

## 版本与覆盖

- 原 Fork：`f8d8399e67ed52375fe620ecfd902d4604b91101`。
- 三方文件基线：官方 v0.2.27，`4f41f253f4422753ce7ba16f7ad7ab5d0bdf05e5`。
- 目标：官方 v0.2.28，`aa5d53fe81509314f371d53e3b3aa6495ac88b00`；tag object `1ba895e11553de878f6a1f2af02f9293b5687a4b`。
- 上游增量：239 commits、461 路径，+42,199/-2,431；133 路径与 Fork 差异重叠。
- 初次三方整合：328 路径直接应用、97 自动合并、30 手工解决冲突，6 份环境/部署示例保留。后续针对 Fork 的编译、行为和回归修复见下文。
- `VERSION` 为 `0.2.28`。没有带入 release tag 之后的上游 main。
- 逐字节比较确认原有 **325 份 SQL 未变**；**657 个 Fork 独有文件全部存在**，无原文件删除；所有重叠文件仍保留与上游的差异，并结合代码审查和回归验证关键定制。

新增能力包括跨平台 Composite 账号池、独立 Ollama Cloud 平台、Codex zstd/可选上游 gzip、Gemini Responses 会话与搜索、GPT Image 2.6 图片/遮罩、Simple 分组隔离、WebSocket 队列与续链修复、CC Switch HTTP/WS 选择、代理搜索和迟到支付恢复。

## Fork 保留与发现的回归

Kiro credits、缓存与独立冷却、XorPay 实例验签和幂等、Access Ban、全期额度、永久重置卡、永久 Token、余额实扣上限、双工作台、本地隐私、分组排序、购买瀑布流、教程和站点品牌均保留。高风险路径独立复审后修复：

1. **Kiro 跨平台池**：补齐可转发/可计数平台门禁，并禁止将 Kiro Messages/Responses 委派到 OpenAI 链。新增 OAuth/API-key 能力、选择/排除回退、普通组与池 count_tokens 及三协议委派断言；确认 count_tokens 不发真实上游请求。
2. **Gemini 私密历史**：`NoContentPersistence` 覆盖新 Responses 历史读取、保存及默认/显式 `store:true`。测试覆盖本地和 Redis 能力缓存；普通历史仍可使用，私密内容不得保存或读取共享历史。
3. **图片报价和结算**：Composite 图片请求没有指定渠道计费来源时，generic/OpenAI 两条结算都保留明确的公开别名价卡；工作台报价标记图片端点并复用该规则。未知别名仍回退实际模型，明确渠道来源不被覆盖。Midjourney 测试覆盖两平台、两结算链及无渠道空来源；保持按次与按张区分。
4. **Token/余额**：新 attempt/WS/Cyber 路径保留冻结倍率上下文和不可丢弃结算；余额通知使用实扣及去重键。独立审查未发现遗留计费阻塞项。
5. **管理前端**：用户批量选择改用当前用户列表，保留 admin 排除；Kiro 排序字段和平台目录保留；平台数与调度桶断言包含 Kiro/Ollama；CC Switch 测试保留安全引用的站点品牌配置节。
6. **教程清洗**：DOMPurify 升级后可能返回 null，安全退回空 fragment；不放宽 HTML 白名单。
7. **测试兼容**：新上游测试的构造器接线补齐 Fork Kiro/封禁参数；MCP 同意页测试用实际弹层移除条件替代固定 50ms 等待，避免负载下过渡动画造成假失败。

Kiro/Gemini/排序/教程及 Midjourney 缺省来源问题均先观察失败再修复。完整测试过程中发现的问题已保留回归，未删除或跳过相关断言。

## 验证命令

命令在对应 backend/frontend 目录执行，数据库测试只连接测试容器。

| 检查 | 结果 |
| --- | --- |
| 原版本 Kiro/Access Ban/payment 单测及图片/支付前端基线 | 通过；前端基线 20 文件 / 214 测试 |
| `pnpm install --frozen-lockfile --ignore-scripts` | 通过 |
| `pnpm exec vitest run --minWorkers=2 --maxWorkers=4` | **463 文件 / 3,996 测试通过** |
| `pnpm typecheck` | 通过；随后 `pnpm build` 再次包含 vue-tsc 检查 |
| `pnpm lint:check` | 最终前端编辑后通过 |
| `pnpm build` | 通过；有大于 500 kB 分包提示，未阻塞构建 |
| `go test -p 2 -tags=unit ./... -count=1` | **全部通过**；service 包 284.209s |
| Kiro/Gemini/用量排序定向新增回归 | 通过 |
| `TestMidjourneyPricingQuoteAndSettlement` / `TestOllamaCloudPlatform_SchedulerSnapshotPlatforms` | 通过 |
| `go build -p 2 ./...` | 通过；最终图片价卡修复由下列 embed 构建再验证 |
| `go build -p 2 -tags=embed -o <临时文件> ./cmd/server` | 通过，使用本次前端构建资源 |
| `go test -p 2 -tags=embed ./internal/web -count=1` | 通过，验证嵌入页面和资源服务 |
| `go vet -p 2 -tags=unit ./...` | 通过 |
| `go mod verify` | 通过：all modules verified |
| 隔离 PostgreSQL/Redis 集成回归（下列命令） | 通过，实际运行且无跳过 |
| `git diff --check` / UTF-8、BOM、替换字符、冲突标记检查 | 通过；471 个变更文本文件 UTF-8 无 BOM/替换字符/冲突标记，390 个 Go 文件 gofmt 检查通过，8 份维护文档本地链接有效 |

集成回归命令：

```sh
go test -p 1 -tags=integration ./internal/repository \
  -run 'TestGatewayCacheSuite|TestGroupTokenQuota|TestWeightedTokenBillingAtomic|TestTokenQuotaConcurrent|TestUsageBalanceFloor|TestResetHistory_ConsumptionReplayAndBulkReset' \
  -count=1 -v
```

临时 PostgreSQL `18.1-alpine3.23` 与 Redis `8.4-alpine` 完成迁移、缓存、永久 Token 并发/幂等、余额扣费/充值并发及回滚、重置记录回归。没有连接生产数据库或触发真实支付/付费生成。

独立审查分为前端、计费/Kiro、隐私/媒体三部分。发现的 Kiro 委派和 Gemini 缓存问题、以及后续图片价卡问题均已修复并复审，无剩余 P1/P2 发现。未进行真实账号的浏览器端到端或生产冒烟测试。

## 部署注意与边界

- 6 份环境/部署示例没有覆盖。新 `gateway.upstream_gzip_request_hosts` 默认空、`simple_mode.group_isolation` 默认关闭，需要时由部署方显式配置。
- 新增 `243_ollama_cloud_channel_monitor_provider.sql` 只扩展监控 provider 约束，完整文件名与旧 243 迁移共存；没有新增 Kiro 监控。所有生产迁移和部署均未执行。
- 上游的自定义 Key 不可用响应统一为 HTTP 400 `API_KEY_UNAVAILABLE`；无法解析的 WS `previous_response_id` 明确报错；Claude API-key 自动缓存语义随版本更新。
- DOMPurify/vue-i18n 及其锁文件随上游升级，Go 依赖未变；HEIC/TIFF 等 Fork 依赖保留。
- 回滚源码可使用原 Fork 提交；生产部署后的迁移回滚需要单独审核，不自动执行数据库回滚。
- 推送完成后，以 origin/main 的提交号及主任务交付回复为准。
