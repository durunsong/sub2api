# v0.2.29 同步与验证记录

2026-12-12。Fork 起点 `5cfadaeb1e15facbbe236f15b87165a8254227d5`，官方基线 `aa5d53fe81509314f371d53e3b3aa6495ac88b00`，官方目标 `b0d97176144fddc6e860a011bb43e10397650165`（tag object `741b541585a3a2f894c62f60d442323a41835584`）。

## 合并与审查

- 23 个提交、88 个路径；合入 83 个功能、测试、构建和开发文档路径。另 3 份 README 与 2 张赞助商图片仅涉及赞助商调整，未同步。
- 以 v0.2.28 作显式三方文件基线。31 个双方变更路径中，30 个对各自官方版本的 Fork 增删行内容相同，另一个是 `go.mod` 的直接依赖 `x/text` 由 v0.43.0 升到 v0.44.0。保留 Fork 的分词器与 Markdown 依赖，账号弹窗保留 `VERTEX_LOCATION_SELECT_OPTIONS` 和新增计费工具导入。
- 官方新测试有四处 `NewAccountHandler` 调用缺少 Fork 的 Kiro 参数，首次编译和 vet 报错。按相邻测试补齐空依赖，保留实际 Kiro 注入及所有断言。
- 复查 GPT-6.3 模型映射、HTTP/WS 推理限制、档位定价及账号地址切换。自定义 API Key 中转可显式选择忽略 `default`，默认关闭，官方地址不适用。窗口开关只控制 OpenAI OAuth 母账号的自动重置，与订阅重置卡无关。
- 675 个原 Fork 独有路径全部保留；327 份原有迁移 SQL 字节不变。未改动 Wire、XorPay、访问封禁、永久 Token 台账、余额下限、工作台隐私与全屏、教程链接、分组排序和购买布局的专属实现。

## 验证

- 修复四处测试构造参数后，`go test -p 3 -tags=unit ./... -count=1` 全量通过。`git diff --cached --check`、改动 Go 文件 `gofmt -l`、UTF-8、BOM、乱码与冲突标记检查通过。未安装 OpenSpec CLI，按仓库现有结构检查记录。
- 前端 `pnpm test:run --maxWorkers=4 --minWorkers=1` 通过 465 个文件、4055 个测试；`pnpm typecheck`、`pnpm lint:check`、`pnpm run build` 通过。构建提示浏览器数据过期及部分分块超过 500 kB。
- Go 1.27.5：`go mod verify`、`go build -p 3 ./...`、`go vet -p 3 ./...`、`go vet -p 2 -tags=unit ./...`、`go test -p 2 -tags=embed ./internal/web -count=1` 和 `go build -p 2 -tags=embed -o <临时文件> ./cmd/server` 通过。
- 临时 PostgreSQL 与 Redis 容器通过 22 个顶层集成测试，无跳过，含永久 Token 发放/支付/退款/并发扣量、余额不透支、回滚、缓存、账单探测及重置记录：

```sh
CI=true go test -p 2 -tags=integration ./internal/repository \
  -run 'TestGatewayCacheSuite|TestGroupTokenQuota|TestWeightedTokenBillingAtomic|TestTokenQuota|TestUsageBalanceFloor|TestResetHistory_ConsumptionReplayAndBulkReset|TestListDueUpstreamBillingProbeAccounts' \
  -count=1 -v
```

不包含生产部署、真实支付或付费生成、真实账号浏览器端到端测试。无新增迁移；回退到原 Fork 前核查自动重置窗口和中转计费选择，旧程序不识别这些新选项。
