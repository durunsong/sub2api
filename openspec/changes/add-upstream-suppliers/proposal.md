# 上游档案和账号归属

[批次 #1 上游管理](https://github.com/durunsong/sub2api/issues/1) · [#2 【上游管理-新增管理入口与关联上游账号】](https://github.com/durunsong/sub2api/issues/2) · 目标分支：`main`（核对基线 `7a0f90218`）

## Why

现有 `/admin/accounts` 管理接入账号；渠道、分组和探测倍率不能表示从哪一家采购。管理员需要在原控制台建立供应商与账号的对应关系。

## What Changes

- 仅在「账号管理」下方增加一个「上游管理」入口。列表、新增、编辑及账号多选留在同页，零用量也可维护。
- 允许一个供应商关联多个既有账号；一个账号至多归属一家。更新名称及关联为一次原子操作，防重名、抢占和并发覆盖。
- 不复制账号凭据，不改变账号生命周期、调度、渠道、分组或扣费。不做删除、自动归属、统计、价格或二级菜单。

## Capabilities

### New Capabilities

- `upstream-suppliers`: 上游档案和账号归属。

### Modified Capabilities

无。沿用已有能力，不替换已归档的规范。

## Impact

扩展 Vue 管理侧栏、路由、国际化与管理 API，Go 管理路由、审计、服务及 PostgreSQL 独立关系表。新增接口按权限隔离；旧账号契约不变。

- 前置：无，批次起点。
- 验收：本项交付组件与接口测试；全链路 E2E 由 [#5](https://github.com/durunsong/sub2api/issues/5) `add-upstream-purchase-estimates` 负责。
