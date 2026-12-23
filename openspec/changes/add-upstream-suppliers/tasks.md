# 上游档案与关联任务

[批次 #1](https://github.com/durunsong/sub2api/issues/1) · [本项 #2](https://github.com/durunsong/sub2api/issues/2) · `main`，无前置。完整 E2E 由 #5 `add-upstream-purchase-estimates` 执行。

## 1. 保存与并发保护

- [x] 1.1 在隔离 PostgreSQL 先写归属集成测试：新增后读回三个账号、同名、空选、已删除、并发抢占和中途异常；确认缺少能力时按预期失败。
- [x] 1.2 新增独立表、引用及唯一约束迁移；在空库和含账号的隔离库验证迁移，确认不自动关联、不修改历史 SQL、旧账号或分组数据。
- [x] 1.3 实现事务内版本校验、锁定、名称规范化和集合替换，运行 `go test -tags=integration ./internal/repository/... -run UpstreamSupplier`，核实重复请求无重复、并发最多一方成功、异常完全回滚。
- [x] 1.4 实现软删除兼容和解除关联，测试解除后能重新选择、无用量可编辑、账号不被删除、历史用量未改写。

## 2. 管理接口和权限

- [x] 2.1 为列表、详情、候选账号、新增和编辑补 handler/service 用例并接入管理组；用分页及跨页多选样例验证候选仅限自身和未分配，响应字段不含凭据及原始配置。
- [x] 2.2 补管理权限、审计和服务器契约测试；运行相关 `go test`，验证普通用户、未登录者、未授权管理密钥均不能读写，伪造已占用账号被拒，原账号 API 不变。
- [x] 2.3 在 `AGENTS.md` 与 `docs/FORK_VS_UPSTREAM.md` 同步管理边界、当前归属口径、迁移及回退顺序，核对文档与真实路由及迁移文件一致。

## 3. 单页入口与弹窗

- [x] 3.1 先补侧栏与路由守卫 Vitest，再注册 `/admin/upstreams` 和国际化文案，验证入口紧邻账号管理、仅一个、无二级菜单，普通用户不能直达。
- [x] 3.2 接入档案列表和共享弹窗；组件测试覆盖空态新增、编辑回显、同名账号消歧、取消、失败保留草稿、并发冲突提示和禁重复提交。
- [x] 3.3 管理员从 `/admin/accounts` 准备三个账号，走侧栏新增、刷新、解除一个、重新关联的闭环；核对明暗主题、原账号列表、分组和倍率探测不变。

## 4. 交付门槛

- [x] 4.1 在 `backend/` 运行 `go build ./...`、`go vet ./...` 与相关 Go 回归，在 `frontend/` 运行 `pnpm vitest run`、`pnpm typecheck`；记录结果及未运行项，确认 #3 可用已保存的当前账号集合查询。

验证：Go 1.27.3 / Node 22.23.2，`go build ./...`、`go vet ./...`、管理鉴权与 handler 单测、`TESTCONTAINERS_RYUK_DISABLED=true CI=true go test -count=1 -tags=integration ./internal/repository/... -run UpstreamSupplier`、`pnpm typecheck`、`pnpm vitest run --maxWorkers=5 --minWorkers=1`（4238 通过）。Docker Desktop 的 Ryuk 初次未映射端口，改用测试框架自带清理并禁用 Ryuk 后 PostgreSQL 18.1 / Redis 8.4 实跑通过；另在含两账号的临时 schema 回放 263，关联 0。Chrome 实跑本地 Vue + Go：账号页核对 4 个预置账号 → 唯一侧栏入口 → 云帆三账号保存刷新 → 取消、解除、再关联 → 深色模式。匿名/普通用户 GET、POST 分别 401/403。受限密钥默认拒绝由路由策略单测覆盖，全批 API 联调归 #5。
