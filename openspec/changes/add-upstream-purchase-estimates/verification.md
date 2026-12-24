# 上游管理验收记录（#5）

[总览 #1](https://github.com/durunsong/sub2api/issues/1) · [子 Issue #5](https://github.com/durunsong/sub2api/issues/5) · `main` 基线 `7a0f90218fac77173fae5f7dcbc583a4015b2a4b`。本分支顺序依赖 #2 `46fd25dce3816df234cb3b646c510ea716c91e3b`、#3 `8cabb54367698d584cddc6379a82b62b5aff0482`、#4 `ba8f92784dfab2ac0e1979117fd5fadb0820a168`；实际验收运行该前置组合加本 Change 的完整工作树。PR 正文记录本次验收提交。未部署或迁移生产，也未调用收费上游。

## 点数证据

|来源|写入与读回|支持范围|排除/缺失行为|
|---|---|---|---|
|Kiro 扣点 `kiro_credits`|Kiro translator 解析上游 usage 扣点 → `backend/internal/service/kiro_runtime.go` → `gateway_usage_billing.go` 仅 `PlatformKiro` 且 `KiroCredits > 0` 时写入 → `usage_log_repo_insert.go` → SQL 153 的 `NUMERIC(20,10)`；本页 `upstream_purchase.go` 在 SQL 定点列中选取可溯源的正值，保持 NULL 与 0 不同|当前有效 Kiro 账号、管理员在同一家供应商显式确认收购点数与该单位相同、命中单条用量日志|历史空值、非正值、非 Kiro、未确认单位均无可估消耗，不把未知作 0；账号或平台配置改变后按当前有效关联保守估算|
|其他上游或采购单位|仓库没有通用可核验扣点列|可保存手填采购价，暂不能确认消耗|不从 Token、请求次数、用量储值、账号价、倍率、用户实付、Demo 系数或其他上游的点数推导|

金额 `按上游 Σ(同单位点数 × 实付/到账)`；纯定点原值转有理数，排序先比未舍入值，展示四位单价、两位金额（图表使用十位字符串再转浮点，仅绘图）。汇总以已知部分为准并标出覆盖，不把缺失伪装为免费。是否能用于实际采购对账不在范围内。

## 环境及验证入口

- macOS arm64，后端 Go 1.27.5，Docker Desktop 29.9.2、PostgreSQL `18.1-alpine3.23`、Redis `8.4-alpine`；Node 22.23.2、pnpm 10.33.2、OpenSpec 2.3.0；浏览器 Playwright 1.62.1 + Chrome 160（复用环境工具，无新产品依赖）。
- 后端 `go build ./...`、`go vet ./...`，以及 `go test -tags=unit ./internal/handler/admin ./internal/server/... ./internal/pkg/adminaccess ./internal/service ./internal/repository -run 'Upstream(Supplier|Usage|Breakdown|Purchase)|AdminAuth|RouteContract|ModelPlaza|UsageLogTotal|DashboardStats|AccountStats|KiroCredits'`。
- 隔离库：`TESTCONTAINERS_RYUK_DISABLED=true CI=true go test -count=1 -v -tags=integration ./internal/repository/... -run 'Upstream(Supplier|Usage|Breakdown|Purchase)'`。Docker Desktop 上 Ryuk 首次端口映射失败；关闭 Ryuk 后由测试 harness 负责清理，实际命中四个测试。
- 前端 `pnpm vitest run --maxWorkers=5 --minWorkers=1`、`pnpm typecheck`。四个 Change `openspec validate <id> --type change --strict --no-interactive`；Git diff、UTF-8 无 BOM 或替换字符检查。

## 复现真实 API + UI

1. 新建独立 PostgreSQL 和 Redis，**只绑定 127.0.0.1** 的未占用端口，例如 57439/57440，数据库名 `upstream_test`，不重用其他环境。Go `go build -o "$TMP_DIR/sub2api" ./cmd/server`。从空临时目录运行二进制，设置 `DATA_DIR` 为该临时目录，`AUTO_SETUP=true`，`DATABASE_HOST=127.0.0.1`、`DATABASE_PORT`、`DATABASE_USER`、`DATABASE_PASSWORD`、`DATABASE_DBNAME=upstream_test`、`REDIS_HOST=127.0.0.1`、`REDIS_PORT`、`SERVER_HOST=127.0.0.1`、`SERVER_PORT=57441`、`TIMEZONE=Asia/Shanghai`，`ADMIN_EMAIL=upstream@example.test`，`ADMIN_PASSWORD` 为测试环境专用密码。确认本地 `/health`。自动初始化只对该隔离数据库执行；Go E2E 会在此库启用默认关闭的模型广场，用于回归读取。
2. 在隔离库预置普通测试用户（仅用于角色隔离，复用测试登录密码）：`INSERT INTO users(email,password_hash,role,status) SELECT 'regular@example.test',password_hash,'user','active' FROM users WHERE email='upstream@example.test';`。设置 `UPSTREAM_E2E_ISOLATED=1`、`UPSTREAM_E2E_URL=http://127.0.0.1:57441`、`UPSTREAM_E2E_DSN=postgres://<test-user>:<test-password>@127.0.0.1:57439/upstream_test?sslmode=disable`、`UPSTREAM_E2E_PASSWORD`。从后端运行：

   ```sh
   go test -tags=e2e -count=1 -v -timeout=300s ./internal/integration/... -run '^TestUpstreamManagement$'
   ```

   必须 `RUN` 及 `PASS`，不能 `SKIP`。用例走真实管理 JWT、账号与档案 API、注册真实受限管理密钥、并发抢占，使用 `UsageLogRepository.Create` 写合成日志并读回；覆盖权限 401/403、15 格及多维用量、过滤边界、2697 点、成本趋势/供应商/模型/账号一致性、调价/冲突/清空/免费/缺点、旧账号/使用记录/仪表盘、用户费用与模型广场不泄漏。初次模型广场 404 已定位为隔离库默认开关，补夹具后再跑。日志打印可重复交给浏览器的 `browser fixture prefix`。
3. 从 `frontend/` 运行 `VITE_DEV_PROXY_TARGET=http://127.0.0.1:57441 pnpm exec vite --host 127.0.0.1 --port 57445 --strictPort`。在有 Playwright 的 Node 环境执行下面命令；`UPSTREAM_E2E_FIXTURE` 是上一步前缀，`UPSTREAM_E2E_VUE_URL=http://127.0.0.1:57445`，复用隔离开关与密码，不访问生产：

   ```sh
   node openspec/changes/add-upstream-purchase-estimates/browser-e2e.cjs
   ```

   实际断言：从账号管理页面登录，通过唯一侧栏进入；键盘展开 15 格，390px 无页面横向溢出；482M → 138M → 114M，反查 40/50/24M、YF-01 52/218M；弹窗实算 0.5800 / ¥1564.26、0.5000 / ¥1348.50，取消不保存、刷新保持、负价不可提交、免费 ¥0.00、清价、缺点、深色模式与普通账号路由拒绝。成本断言使用 Go 测试经真实用量写入路径预置的独立 Kiro 数据，不从矩阵推导。脚本只打印合成用量和通过项，不保留带凭据的页面或网络记录。
4. 停止两个测试服务，移除本次命名的隔离 DB/Redis 容器。复用时重新运行 Go E2E 获取新前缀；整个过程从不连接远程收费上游。没有以 Demo、Mock 或跳过当作真实 E2E。

## 剩余限制

未做生产容量或外部上游账单精度测试，不能外推到账单。并发版本、受限身份、错误响应、部分覆盖及事务最终语句失败由服务端用例断言，未逐一在浏览器重演；UI 与 API 各自覆盖其入口。工程标准库未绑定；工作区索引指向 `liangwei0101/engineering-standards`，克隆、API、固定案例原文 404，无可核实的实读提交、同提交正反例或检查器；按项目规则、数据库约束、隔离联调和十进制测试替代。

## 最终结果

构建、vet、专项 Go 单测、4 个隔离 PostgreSQL 集成用例、前端类型检查、全量 Vitest **4,242/4,242**、四个 OpenSpec strict 校验退出码均为 0。另在含原版档案的临时 schema 回放 264，原行保留且三项采购列为空。Go 真实 E2E 明确命中 `TestUpstreamManagement`，`PASS`（用例 0.65s），未跳过。Chrome 联调脚本退出码 0，另核对请求趋势指标、27 模型翻页的全量合计 378、部分覆盖以及普通账号的页面拒绝。可用 `UPSTREAM_E2E_SCREENSHOT` 保存合成数据的主内容区截图；未提交测试截图或临时配置。
