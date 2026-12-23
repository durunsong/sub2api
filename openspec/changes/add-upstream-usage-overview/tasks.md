# 上游统计与趋势任务

[批次 #1](https://github.com/durunsong/sub2api/issues/1) · [本项 #3](https://github.com/durunsong/sub2api/issues/3) · `main`。依赖 #2 `add-upstream-suppliers`；#5 `add-upstream-purchase-estimates` 负责完整 E2E。

## 1. 统计契约和数据集

- [x] 1.1 在 #2 的隔离库按总览编写三账号五模型夹具，另备未分配和其他上游同名模型；先运行聚合测试，确认没有按上游过滤时可检出误计。
- [x] 1.2 实现站点本地日窗口和参数校验，单测覆盖 1/7/14/30 天、跨月、夏令时、起点包含、终点排除、空桶及非法周期拒绝。
- [x] 1.3 复用出站模型维度建立统一筛选集；测试请求名、响应名与出站名不一致、空白回退、未知厂商、同账号跨厂商、未关联和空集合均按规范处理。
- [x] 1.4 实现请求、输入、输出、两类缓存和总 Token 的集合聚合。执行 `go test -tags=integration ./internal/repository/... -run UpstreamUsage`，核对 482M、270M/138M/74M、114M 和三条特殊日志共 3 请求/200 Token，含 Kiro、TTL 不重复。

## 2. 查询与页面联动

- [x] 2.1 在受保护管理组接入只读查询及最小响应；补 Go 契约测试，验证越权、参数错误和失效 ID 不返回宽泛数据，概览、趋势、厂商及供应商汇总一致。
- [x] 2.2 对照同窗口旧模型统计，检查隔离库查询计划与请求次数；用增加账号数的对照证明无逐账号查询，记录两种数据量下的结果。
- [x] 2.3 接入周期、上游、厂商及名称组合过滤，补 Vitest 证明选云帆、点 Anthropic、查 Sonnet 依次得 482M、138M、114M，清除及重置正确且无用量档案仍可编辑。
- [x] 2.4 完成两个指标、小时/日趋势、可取消厂商占比和图标兜底；组件测试核对原始数总和、零分母、空结果、加载、重试及乱序响应保护。
- [x] 2.5 验证同一会话换日、保存账号归属后重新查询不显示旧数据；在 `AGENTS.md` 与 `docs/FORK_VS_UPSTREAM.md` 记录过滤规则、日志计数与估算边界，核对与接口测试一致。

## 3. 交付门槛

- [x] 3.1 在 `backend/` 执行 `go build ./...`、`go vet ./...`、相关 `go test`，在 `frontend/` 执行 `pnpm vitest run`、`pnpm typecheck`，回归 `/admin/usage` 及仪表盘；记录真实结果并将共用夹具交给 #4 和 #5。

验证：Go 1.27.5 / Node 22.23.2 / PostgreSQL 18.1。隔离库按日志写入路径核对 482M、三厂商、Sonnet 及缓存三条日志，对照旧出站模型统计 218M。`EXPLAIN (ANALYZE, FORMAT JSON)` 实跑同一聚合 SQL，在 1/3 账号的小样本均用 `idx_usage_logs_created_requested_model_upstream_model` 及 `upstream_supplier_members`；查询固定一次，不是生产容量测试。Go 构建、vet、路由/聚合/窗口单测、相关 API 回归通过；`pnpm typecheck`、Vitest 全量 4240 通过。Chrome 本地真实 Vue+Go 核对 482M → 138M → 114M → 重置，Vitest 核对换日、空结果及乱序。全矩阵与原用户侧串行回归交给后续项。
