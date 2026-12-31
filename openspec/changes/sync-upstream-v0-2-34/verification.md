# v0.2.34 同步验证（2026-12-31）

## 范围

- 官方 `v0.2.33..v0.2.34`：46 个提交、114 个路径；其中 43 个与 Fork 历史改动重叠。
- 三方结果：上游 114 个路径全部覆盖，Fork 自定义路径全部保留；仅新增本文件对应的迁移集成断言与流式拒答、879AI 资格回归测试。
- 版本：`backend/cmd/server/VERSION` 为 `0.2.34`。

## 定制保护

- `Kiro` 的三条账号选择路径都在确定渠道限制前保留 429 短暂冷却恢复。
- `XorPay`、Access Ban、注册风控、订阅重置卡、永久 Token、余额不透支、媒体工作台、年度报告和模型广场代码路径仍存在。
- 私密请求的拒答、上游错误和 Ops 事件正文仍由 `NoContentPersistence` 清空；`invalid_prompt` 只有明确安全/策略措辞才记录为仅留证。
- `255_recreate_ops_alert_silences.sql` 与已有 `255_weighted_token_subscriptions.sql` 以完整文件名共存，历史迁移未修改。

## 自动化检查

- 初次全量 Go 单测出现 `TestServerTimingConnectorRecordsDriverCallsWithoutRowLifetime` 计时失败，随后中断；待复验，不计作通过。
- 隔离 PostgreSQL/Redis 集成回归通过 39 个顶层测试，包括两份 255 迁移、静默记录重跑与定制链路。
- 前端初测 500 文件、4353 项通过。补充映射提示词用例后，账号测试弹窗单文件 5 项通过。

## 限制

未连接生产支付渠道、生产数据库或真实模型账号，未执行生产迁移。
