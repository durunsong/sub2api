## 发布基线

- Fork：`7afc10789acb11ecce85dafa9c331e9e47bf90fb`。官方 `v0.2.32`：`998890b2d8841464191cea06a297b27d39adb2f6`；`v0.2.33`：`efc24fdc0bc22376cb0c5652960c4637269155b9`。本次以正式标签差异为准，未拉入标签后的主线。
- `git rev-list --count v0.2.32..v0.2.33` 为 191。对比四棵文件树：上游变更 328 个路径，117 个与 Fork 重叠，17 个冲突；无删除。`frontend/src/utils/imageUsage.ts` 在 Fork 已完整支持 8K，保留可复用的尺寸列表。其余 327 个路径均有增量；非重叠路径除测试适配和支付结果页回退修复外均与标签一致。
- 保护项：Kiro 与 Grok 的 Wire 注入、Access Ban 注册限制、XorPay、订阅重置卡、余额结算和 VersionBadge 保持。合并保留 Kiro 模型映射、直连和冷却、credits 与缓存分桶、私密工作台隔离、Gemini 生图响应限额、管理员清空错误日志筛选和 Kimi K3.2 Flash 定价。

## 审查与回归

- 合并前用上游充值测试复现 `2.175 → 2.17`，升级后为 `2.18`。付款成功仍与履约分开；订单轮询返回空值后只允许回退到同一笔交易，登录失效或并行支付不串单。
- 新增测试先复现私密拒答第二段回填原文，以及通用网关异步审核丢失私密上下文。修复后只保留分类，不影响普通拒答证据。独立的 `response.refusal.done` 在空终态前仍可识别，明确图片安全结束原因只留证、不计入封禁。
- 原生 Gemini 有按次搜索费时排除响应模型重计价，避免覆盖基线 Token 价。Messages 对已经产出完整图片的读错、缺终态和失败终态保留部分计量并返回错误，不再切换账号重复生成；普通首包前失败仍可换号，不新增重试扣款。

## 验证

- `GOMAXPROCS=4 go test -p 2 -tags=unit ./... -count=1 -timeout 15m` 全量通过，67 个有测试的包；`internal/service` 约 301 秒。
- `git diff --cached --check`、OpenSpec 严格校验、文档新增相对链接与 UTF-8 / BOM / 替换字符检查通过。
- 后端：`GOMAXPROCS=3 go build -p 1 ./...`、`GOMAXPROCS=3 go vet -p 1 ./...` 通过；变更的 Go 文件 `gofmt -l` 无输出。
- 本地 Docker 临时 PostgreSQL / Redis：`CI=true GOMAXPROCS=3 go test -p 1 -tags=integration ./internal/repository -run '^Test(MigrationsRunner_(ConcurrentInstancesSerializeOnSessionLock|IsIdempotent_AndSchemaIsUpToDate|AuthIdentityAndPaymentSchemaStayAligned)$|UsageBalanceFloor|UpstreamSupplier|IPBanEffectiveFilter|TokenQuota|ConsumeResetCard|GroupTokenQuota|ResetCardVoucher|LegacySubscriptionTokenQuota)' -count=1 -timeout 8m -v` 通过 29 个顶层测试。
- 另用隔离 PostgreSQL 从旧 CHECK 和已有结算记录验证 `254_allow_8k_image_usage.sql`：旧约束拒绝 8K，新约束接受 8K、历史尺寸、混合尺寸及视频豁免，拒绝 16K 和缺尺寸的图片；实扣与平台承担金额不变。迁移器按完整文件名和校验和处理，未修改历史 SQL。
- 前端：`pnpm install --frozen-lockfile --ignore-scripts`、`pnpm run test:run --maxWorkers=4 --minWorkers=1`（496 文件、4,300 项）、`pnpm run typecheck`、`pnpm run lint:check`、`pnpm run build` 通过。原有 `UpstreamReport.spec.ts` 未使用变量警告，Browserslist 数据和大分包提示未改。

## 发布边界

只推送 Fork 的 `main`，不推标签、不部署、不接生产库。未使用真实支付渠道、外部模型或生产账号进行端到端测试。上线时按 [设计](design.md) 备份、安排 CHECK 变更锁窗口并核验在途数据。
