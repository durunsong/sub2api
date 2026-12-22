## ADDED Requirements

### Requirement: 定制版同步官方 v0.2.32
系统 SHALL 提供官方 v0.2.32 的发布能力，并保留 Fork 已有功能。

#### Scenario: 模型与网关升级
- **WHEN** 用户调用 Claude 5.6、Composite、Codex/MiniMax 或国产模型能力
- **THEN** 使用新版模型目录、定价、协议适配和账号选择行为

#### Scenario: Fork 定制保持
- **WHEN** 请求经过 Kiro、XorPay、Access Ban、订阅计费或私密工作台路径
- **THEN** 保持既有 Fork 的协议、权限、计费与内容隔离语义

#### Scenario: 版本同步
- **WHEN** 检查当前程序版本与数据库升级范围
- **THEN** 版本为 0.2.32，且不新增数据库迁移
