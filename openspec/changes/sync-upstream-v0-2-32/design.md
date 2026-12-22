## 范围与决策

基于官方 `v0.2.31..v0.2.32` 标签增量 `998890b2d8841464191cea06a297b27d39adb2f6`，整合至 Fork `6fd7775f794d1c0554f125172cc1fbe7675bd0ce`。不将官方主线合并进 Fork，逐文件处理重叠差异。

保留 Kiro 专用协议、token provider 注入顺序与 credits 计费，XorPay、Access Ban、Fork 余额/订阅/计费边界、私密工作台数据隔离和前端定制。合并示例 URL 白名单时保留 Kiro/AWS 主机并添加官方 MiniMax/OpenCode Go 主机。上游无新增 SQL 迁移。

## 验证和发布边界

运行 Go 单元测试、构建与 vet；运行前端测试、类型检查和生产构建。审查后仅推送 Fork `main`，不创建发布标签、不部署、不连接生产数据库。
