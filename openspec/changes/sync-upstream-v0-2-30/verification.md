# v0.2.30 同步与验证记录

2026-12-17。Fork 起点 `98b5c760dff1ac2aa119e51b0a3f1bbab0848e37`，官方基线 `b0d97176144fddc6e860a011bb43e10397650165`，官方目标 `bbdd6de93857a7c3c1a678488f9a963ba4406896`（tag object `6d6e2ec9b296e036c91f32bcac7a61157e543ec3`）。GitHub `releases/latest` 与远端 tag 均确认目标版本。

## 范围与审查

- 以官方 v0.2.29 为三方合并基线，移植官方 99 个提交涉及的 163 个路径，不合并 tag 后的主线。60 个路径与 Fork 重叠，6 个有显式合并冲突。714 个原 Fork 独有路径均保留，330 份原有 SQL 字节不变，无新依赖或迁移。
- 保留 Kiro 协议与 credits、既有代理路由、余额下限、永久 Token、重置卡、XorPay、站内教程、发票、双工作台、用量/分组展示倍率、CC Switch 站点身份和各管理界面。视频按轮统计复用 Fork 定价上下文；保留 WebSocket 各轮 Token 冻结上下文及上游 compaction 标签与重试缓存修复。
- 合并回归复现了按应扣金额倒推封顶前余额的问题；使用数据库提交的扣前/后快照，保留通知去重身份及 8 位小数舍入。分组 API 契约测试加上与计费倍率不同的展示倍率，避免测试快照漏字段。
- 独立审查从规范/安全与规格/行为两轴检查变更，共确认 5 个去重问题：代理缺失回退直连、断线后发起新尝试、视频排空期间提前释放槽位、断连日志记录错误原文、永久 Token 上传与清理不对称。修复前五组回归均按预期失败；修复后四个相关 Go 包的定向回归全部通过。

## 验证与上线边界

- Go 1.27.5：`GOMAXPROCS=4 go test -p 2 -tags=unit ./... -count=1`、`go vet -p 1 ./...`、`go vet -p 1 -tags=unit ./...`、`go mod verify`、`go build -p 1 ./...`、`go test -p 1 -tags=embed ./internal/web -count=1` 和 `go build -p 1 -tags=embed -o <临时文件> ./cmd/server` 通过。
- `CI=true GOMAXPROCS=4 go test -p 1 -tags=integration ./... -count=1` 全量通过（临时 PostgreSQL/Redis，58 个有测试的包）。首轮高并行时原有 SQL 计时比较失败；不改该测试，单独 `-count=5` 和最终全量复跑均通过。
- 前端 `pnpm test:run --maxWorkers=4 --minWorkers=1` 通过 469 个文件、4,101 项测试；`pnpm typecheck`、`pnpm lint:check` 和 `pnpm run build` 通过。构建有浏览器数据过期和部分分块大于 500 kB 的提示。
- 部署脚本语法、Apple Container 模拟生命周期、Docker Compose 安全/网关环境/资源/Simple 模式与 Caddy 缓存策略检查通过。差异、Go 格式、UTF-8、BOM、替换字符、冲突标记与新增文档引用路径通过检查。
- Go 静态检查使用上述 `go vet`；`golangci-lint` 留给仓库 CI。未运行真实账号端到端或生产回归；本机未安装 OpenSpec CLI，按仓库现有变更结构及相对链接进行校验。

本次仅提交应用源码，不触发 tag 发布，不访问生产，不执行实际支付、付费推理或账号端到端测试。新视频能力默认关闭，启用前须确认原生 OpenAI OAuth、内容安全策略和单实例内存容量，多副本按 Authorization 保持路由亲和。
