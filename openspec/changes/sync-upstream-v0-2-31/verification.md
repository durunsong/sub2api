# v0.2.31 同步与验证记录

2026-12-21。Fork 起点 `6b5834ef4670b6b2c8fcda2f9c1ab908906aacb0`。官方 `v0.2.30..v0.2.31` 涉及 103 个提交、380 个路径；目标 tag `c9181a2d38cf1c89375a2e90bee3dd2c5faaecd4` 指向 `eb78a3370021d777dba47b3c5774e8165c49eea3`。未引入标签之后的提交。

## 合并及代码审查

- 使用 `git merge-tree --merge-base=v0.2.30` 三方整合。134 个路径有双方改动，25 个文件存在显式冲突。380 个上游路径中 1 张图已与目标版本相同，其余均纳入提交。原 Fork 的 776 个独有路径全部保留；原有 332 份 SQL 内容不变。新迁移按 `schema_migrations.filename` 区分，新增可空的 8K USD 单价，无历史回填。
- 重新生成 Ent、Wire，保留 Kiro、访问封禁、邮件发送任务的生命周期。Kiro 续绑与失败回滚使用分组 TTL。保留 XorPay、订阅重置卡、全期额度、永久 Token、余额下限、品牌、发票、教程、模型广场及双工作台。认证快照升至 v30，避免与已有的 v29 永久 Token 配置冲突。
- 升级前用目标版本测试复现 GLM-5.4、GLM-5.3-FlashX 和 Jev 的计价差异。订阅进度改用归一化快照：日周 USD 和 token 同步推进，全期用量不清零，终点仍为订阅到期时间。版本徽章重启测试通过回滚面板触发，不恢复在线更新。
- 按规范、功能两条线交叉审查。新增用例复现私密请求在 OpenAI 普通安全拒绝、Cyber Policy、Claude Safeguard 三条路径中留存原文。异步前排除提示词和上游回显，保留风险判定、计费快照和必要元数据，服务层再次检查隐私标记。
- 复现并修复 Gemini 8K 在途估算不足、原生 Nano Banana 3 无预留、工作台尺寸和报价缺失、模型广场官方档位被覆盖、混合用量遗漏。8K 聚合请求在转发前检查解码预算，旧型号保持原限制。HTTP 测试核验 8K 官方参考价不泄露渠道和分组报价。

## 验证

- 前端 `pnpm run lint:check`、`pnpm run typecheck`、`pnpm run test:run --maxWorkers=4 --minWorkers=1`（482 个文件、4,208 项测试）、`pnpm run build` 通过。构建仍提示浏览器数据过期及部分分块较大。
- Go 1.27.5：`GOMAXPROCS=4 go test -p 2 -tags=unit ./... -count=1 -timeout 15m` 通过（67 个有测试的包）。一次额外诊断使用的 4 分钟超时不足以跑完 service 包；正常全量套件通过。`go mod verify`、`go build -p 1 ./...`、`go vet -p 1 ./...`、`go vet -p 1 -tags=unit ./...`、`go test -p 1 -tags=embed ./internal/web -count=1`、`go build -p 1 -tags=embed -o <临时文件> ./cmd/server` 通过。`golangci-lint run --new-from-rev=6b5834ef4 --timeout=8m ./...` 无新增问题。
- `bash -n deploy/install.sh`、Apple Container 模拟生命周期、Compose 安全/网关环境/资源/Simple 模式、Caddy 缓存策略通过。安装脚本测试需要 Bash 4+ 和支持负行数的 head；在本机已有的隔离 Linux 容器内以只读挂载和禁网方式通过，不运行真实安装。
- `CI=true GOMAXPROCS=4 go test -p 1 -tags=integration ./... -count=1 -timeout 15m` 最终全量通过（59 个包返回 ok，临时 PostgreSQL、Redis）。首轮仅原有 `TestResetHistory_ConsumptionReplayAndBulkReset` 排序断言失败；消费时间来自数据库，管理员操作时间来自应用，跨时钟先后存在不确定性。未修改测试或排序规则，原用例定向 `-count=10` 和完整复跑均通过。
- 核对标签差异、迁移原文、Wire 定制注入、Go 格式、`git diff --cached --check`、UTF-8、BOM、异常替换字符、冲突标记、文档结构与链接。本机无 OpenSpec CLI，按既有目录及 spec 场景结构检查。

## 发布边界

仅推送 Fork 的 `main` 分支，不创建发布标签，不部署、不访问生产数据库，不调用真实支付、付费模型或第三方账号。上线前备份数据库并检查迁移记录。热重载排空在途请求，但不会转移进程内 OAuth 会话或临时 MP4；应等待授权和视频操作完成。回退可使用上一版程序并保留可空的新列。
