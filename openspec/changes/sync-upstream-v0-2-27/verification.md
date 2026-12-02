# v0.2.27 同步验证（2026-12-02）

官方标签 `4f41f253f4422753ce7ba16f7ad7ab5d0bdf05e5`。Fork 起点 `4aa417ba6bed039842c50cd31b4465a55352d49d`。官方增量 86 个提交，179 个路径，其中 62 个与 Fork 有重叠。178 个路径已整合，受保护的环境示例保持原版本。Compose 示例透传 Antigravity 的地址和冷却参数。已有 `golang.org/x/image` 从 v0.41.0 升到 v0.45.0。

## 审查与回归

- 私密图片和 Muse 请求继续在请求上下文执行内容审核，避免与普通流量共享放行缓存或后台调用。回归先观察到四次请求只调用一次模拟审核端，修复后按预期调用三次。普通流量仍可使用上游新增的账号排除和缓存。
- 延迟审核的正文副本受已有请求内存预算约束，容量不足返回 503。异步图片任务接管正文和审核副本的预留。覆盖选号、故障切换、任务结束和缓存决策。用户端用量页保留自定义费用可见性。
- 模拟上游在首个可见输出前报告 19 个输入和 3 个输出 token，再断开连接。端到端 handler 测试验证第一轮请求 ID、一次上游调用、一次用量记录。Kiro Messages 的 429 提示覆盖原值、上限、缺省三种情况。
- 隐藏的 Codex 自动审核模型在账号映射与透传过滤下保留原始条目，账号资格、套餐倍率和分组有效白名单仍决定可用范围。真实版本标签的发布演练与正式发布共用版本检查。

## 验证命令

- 前端执行 `pnpm exec vitest run --minWorkers=2 --maxWorkers=5`，460 个测试文件，3,840 项通过。`pnpm typecheck`、`pnpm lint:check`、`pnpm run build` 通过。生产构建提示 Browserslist 数据较旧及部分 chunk 大于 500 kB。
- 后端执行 `go build -p 2 -tags=embed ./...`、`go vet -p 2 -tags=unit ./...`、`go mod verify`，全部通过。
- `go test -p 1 -tags=integration ./internal/repository -run 'TestGatewayCacheSuite|TestGroupTokenQuota|TestWeightedTokenBillingAtomic|TestTokenQuotaConcurrent|TestUsageBalanceFloor|TestResetHistory_ConsumptionReplayAndBulkReset' -count=1 -v` 通过。临时 PostgreSQL 和 Redis 的 13 个顶层用例通过，含子测试共 42 条通过记录。
- 发布工具使用 Python 3.12 和已有的 PyYAML 6.0.3，`python -m unittest discover -s .github/release-tools` 的 13 项测试通过。镜像发布命令由测试替身捕获。
- `git diff` 核对 353 个历史迁移文件，其中 325 份 SQL 全部与初始 Fork 一致。真实支付、模型和生产部署不在本次本地验证范围。
- 最终 `go test -p 1 -tags=unit ./... -count=1` 全部通过，handler 69.480 秒，service 268.238 秒。独立审查发现的计量重放、审核生命周期、Kiro 退避、目录映射与发布演练问题已修正并有定向回归。
- `git diff --check`、改动 Go 文件 `gofmt -l` 和 UTF-8 检查通过。192 个交付文本文件无 BOM、替换字符或未解决的冲突标记。
