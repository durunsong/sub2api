## ADDED Requirements

### Requirement: 同步 v0.2.34 并保持定制行为
系统 SHALL 提供官方 v0.2.34 的功能，同时维持 Fork 权限、计费、隐私和品牌约束。

#### Scenario: 网关空池
- **WHEN** 候选耗尽或受渠道限制
- **THEN** 保留 Kiro 冷却恢复，临时不可用不误报模型被限制，渠道确实不支持时按新版返回模型不可用

#### Scenario: 协议与计量
- **WHEN** 使用 WS、Responses Lite、Messages、Gemini 图片或内容审核
- **THEN** 按标签处理传输、拒答及镜像图片计量，保留私密工作台正文隔离、Kiro credits 和原扣费边界

#### Scenario: 管理与存量功能
- **WHEN** 测试账号、取消用量导出、设置告警静默或使用已有定制功能
- **THEN** 提供新版管理交互，静默表与永久 Token 迁移共存，保留 XorPay、Access Ban、订阅重置卡、年度报告、工作台及品牌定制
