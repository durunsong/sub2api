# 上游明细与交叉核对任务

[批次 #1](https://github.com/durunsong/sub2api/issues/1) · [本项 #4](https://github.com/durunsong/sub2api/issues/4) · `main`。依赖 #3 `add-upstream-usage-overview`；#5 `add-upstream-purchase-estimates` 承担完整 E2E。

## 1. 扩展查询

- [x] 1.1 复用 #3 筛选集与 [核对矩阵](design.md)，先写三维分组、展开和交叉汇总集成测试，确认缺少分组能力时出现预期失败。
- [x] 1.2 增加稳定分组键、请求和 Token 双向排序、分页与完整合计，验证同值翻页不重复、不漏行，分组前后与 #3 相等。
- [x] 1.3 实现按需展开、矩阵及双向来源查询；运行 `go test -tags=integration ./internal/repository/... -run UpstreamBreakdown`，逐格核对 15 个数、行列合计 482M、缺格和真实零值、同名跨上游来源与缓存拆分。
- [x] 1.4 接入管理 API，补越权、非法分组、排序、父键越界和大矩阵分块测试；检查展开不绕过过滤、查询不随单元格逐个增加。

## 2. 在同一明细表完成下钻

- [x] 2.1 用 Vitest 驱动三种分组、一致合计及排序翻页；验证默认按上游，切换维度仍保留周期、供应商、厂商和搜索条件。
- [x] 2.2 实现矩阵、图标、精确数值及「查看模型明细」；组件测试核对从展开行锁定上游、Sonnet 114M 来源 40/50/24M，YF-01 按厂商 52M、清厂商后 218M。
- [x] 2.3 加入局部重试、失效行收起和迟到响应保护；模拟先后两次筛选，断言前次返回不覆盖当前行和汇总。
- [x] 2.4 检查键盘展开收起、焦点、明暗、窄屏局部横滚与未知模型兜底；在 `AGENTS.md` 及 `docs/FORK_VS_UPSTREAM.md` 记录下钻边界，核对无额外路由及菜单。

## 3. 交付门槛

- [x] 3.1 在 `backend/` 实跑 `go build ./...`、`go vet ./...`、相关 `go test`，在 `frontend/` 实跑 `pnpm vitest run`、`pnpm typecheck`；记录三个视角的整数交叉核对结果，向 #5 提供成本列和排序的接入位置。

验证：Go 1.27.5 / PostgreSQL 18.1；`go build ./...`、`go vet ./...`、管理与服务单测、`TESTCONTAINERS_RYUK_DISABLED=true CI=true go test -tags=integration -count=1 ./internal/repository/... -run 'Upstream(Supplier|Usage|Breakdown)'` 通过。独立校验 15 格、两轴、同 ID 行页码、分页合计与父键限界。Node 22.23.2，`pnpm typecheck` 与 Vitest 全量 4241 通过。大矩阵按稀疏组合分页，避免把未载入的真实格子误画成缺失。

真实 Chrome + Vue/Go：经侧栏打开云帆，键盘展开 3×5 矩阵并对照行列；390px 视口核对页面不横向溢出；同页按模型与 Anthropic 反查 40/50/24M；改按账号查看 52M，清厂商恢复 218M。组件断言局部重试、切换失效、排序与分页事件。
