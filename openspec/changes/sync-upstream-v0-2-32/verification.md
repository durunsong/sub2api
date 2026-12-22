## 同步来源与范围

- 官方标签：`v0.2.32`，目标提交 `998890b2d8841464191cea06a297b27d39adb2f6`。
- Fork 基线：`6fd7775f794d1c0554f125172cc1fbe7675bd0ce`。
- 上游增量：25 个提交、105 个变更路径；35 个路径同时含此前 Fork 修改。
- 未发现上游数据库迁移。Kiro/XorPay/Access Ban、Kiro Wire 注入、订阅重置卡与既有迁移保持在 Fork 基线中。
- 手工合并 `deploy/config.example.yaml` URL 白名单：新增官方 MiniMax 中国站与 OpenCode Go 域名，保留 Fork Kiro/AWS 域名。

## 验证结果

- `GOMAXPROCS=4 go test -p 2 -tags=unit ./... -count=1 -timeout 15m`：通过；全部 Go 单元包完成，service 包约 305 秒。
- `GOMAXPROCS=4 go build -p 1 ./...`：通过。
- `GOMAXPROCS=4 go vet -p 1 ./...`：通过。
- `pnpm run test:run --maxWorkers=4 --minWorkers=1`：通过，483 个文件、4,226 项测试。
- `pnpm run typecheck`、`pnpm run lint:check`：通过。
- `pnpm run build`：通过；Vite 提示 Browserslist 数据过期及既有 chunk 体积较大。
- `git diff --check`、UTF-8/BOM/替换字符检查：通过。

## 审查结论

重点复核 35 个重叠路径中的模型兜底价格、Claude 5.6 倍率/档位、Composite 无账号错误覆盖规则、账号与用户资料并发竞态、OpenAI/Codex 协议转换，以及 URL 白名单。未发现会覆盖 Kiro、私密工作台、订阅/支付/封禁或 UI 定制的差异。无新增依赖；`parse5` 安全 override 随官方锁文件同步。

## 推送边界

仅推送 Fork `main`。不创建发布标签，不执行部署或生产数据库迁移。
