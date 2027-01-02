# v0.2.35 同步验证（2027-01-02）

## 标签与范围

- 从 Fork `afc952454` 出发，以官方 `v0.2.34`（`73c6954c4`）为三方基线，合入 `v0.2.35`（`ec1dc65149d03e2d202f1f889051b97a736965c6`）。不带入后续主线变更。
- 官方区间有 37 个提交、80 个路径，新增 4,418 行，删除 310 行。Fork 与原基线有 1,783 个差异路径，其中 25 个与本次发布重叠。三方合并无冲突。逐文件比对合并前后的增删行，确认官方增量和重叠路径的 Fork 增量均已保留，再独立复核 12 个代码与测试文件的审查修订。
- `backend/cmd/server/VERSION` 更新为 `0.2.35`。未改历史迁移、依赖或生产配置，示例配置仅更新注释。原有工作台任务清单和未跟踪演示文件不随本次提交。

## 审查与定制保护

1. 渠道加载失败时，上游批量生图会继续使用分组价。先复现首次错误和错误缓存期间的错误回退，再让限制校验与定价共用一次严格读取的渠道快照。读取失败时拒绝报价，正常无渠道时保留回退。目录和批量定价共用模型基础名解析。已有单价快照的任务继续使用快照结算。
2. 账号批量编辑此前未传入 Antigravity 的混合调度状态。已补齐手选和筛选预览的状态传递，按平台取兼容分组交集。Kiro 独立于 Anthropic，Simple 模式仍隐藏 Composite。筛选预览仅取前 100 条，服务端写入前校验整个批次。
3. 保留 Kiro credits、XorPay、Access Ban、充值赠金限制、钱包不透支、永久 Token、重置卡、年报和工作台隐私边界。用量页集成测试补充登录状态和充值面板替身，未改变用量页产品行为。

## 验证记录

- xAI 负数重试时间测试在旧版返回 -30，合入后返回 0。批量生图渠道异常及 Antigravity 兼容测试均先观察到预期失败，修复后通过。
- `go test -tags=unit -count=1 ./internal/service -run …` 单独复验批量生图、分组兼容、Kiro credits、XorPay、充值权益和私密工作台，共 84 个顶层测试通过。
- `CI=true go test -tags=integration -count=1 -v ./internal/repository -run …` 在临时 PostgreSQL 和 Redis 上分两轮通过 36 和 74 个顶层测试，无跳过。覆盖 24 小时可用率、用户排序、批量生图、余额并发扣费和回滚、订阅、赠金、封禁、兑换码、推广、告警和迁移幂等。
- `pnpm vitest run --minWorkers=1 --maxWorkers=5` 通过 503 个文件、4,400 项测试。首次运行仅设工作线程上限导致配置冲突，调整上下限后发现两项用量测试缺少登录状态。补齐测试环境后，四文件定向复验 94 项和全量复验均通过。
- `pnpm run typecheck`、`pnpm run lint:check` 和 `pnpm run build` 均通过。ESLint 保留未改动的 `UpstreamReport.spec.ts:60` 未使用变量警告。构建提示浏览器数据过期和部分产物超过 500 kB。
- `go test -tags=unit -p 4 ./internal/...` 与 `go test -tags=unit -p 2 ./cmd/... ./ent/... ./migrations/... ./pkg/...` 合计 68 个有测试的包全部通过。`go build ./...`、`go vet ./...` 和 `go vet -tags=unit -p 2 ./...` 通过。
- 前端构建后重新执行 `go build -tags embed` 编译服务端，`-version` 输出 `Sub2API 0.2.35`。`go test -tags=embed -count=1 ./internal/web` 通过。
- `openspec validate sync-upstream-v0-2-35 --strict`、`git diff --cached --check`、改动 Go 文件的 `gofmt -l` 和 UTF-8 检查通过。未发现 BOM、异常替换字符、常见乱码或合并冲突标记。

## 边界

验证使用本地测试环境，未接入真实支付或模型渠道，未执行生产迁移或部署。回退及在途任务处理见[设计记录](design.md)。
