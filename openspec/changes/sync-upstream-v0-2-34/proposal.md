## Why

将定制版从 v0.2.33 升至官方 v0.2.34，不覆盖已有业务或带入标签后的改动。

## What Changes

- 按标签增量同步网关调度、协议转换、计量、风控、监控和管理端修复。
- 新增 Ops 静默表修复迁移，保留永久 Token 订阅及历史迁移。

## Capabilities

### New Capabilities

- `sub2api-sync`: 验证新版本与 Fork 契约共存。

### Modified Capabilities

无。

## Impact

Go 后端、Vue 管理端、迁移和版本文档。仅推送 Fork main，不发标签、不部署。
