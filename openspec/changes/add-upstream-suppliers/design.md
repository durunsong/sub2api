# 上游管理入口和归属设计

## Context

[总览 #1](https://github.com/durunsong/sub2api/issues/1) · [本项 #2](https://github.com/durunsong/sub2api/issues/2) · `main`。无前置。为 #3 提供当前账号集合，为 #5 提供弹窗和事务；完整 E2E 由 `add-upstream-purchase-estimates` 承担。

`frontend/src/components/layout/AppSidebar.vue` 的管理菜单中 `/admin/accounts` 后为 `/admin/plugins`。`frontend/src/router/index.ts` 的 `AdminAccounts` 已有登录、管理员守卫。`backend/internal/handler/admin/account_handler.go` 的 `List` 有搜索、分页及 `lite` 模式，但精简账号列表仍不是供应商候选字段白名单。

## Goals / Non-Goals

**目标**：独立保存采购归属，账号零调用时亦可管理。**非目标**：用渠道、用户分组、探测地址推断归属，或把统计、采购配置塞入通用账号 DTO。

## Decisions

1. **入口及列表**：复用 `AccountsView.vue` 的管理布局、弹窗、国际化、主题和侧栏可见性模式；新路由 `/admin/upstreams` 紧随账号管理，前端 API 归入 `frontend/src/api/admin/`。新增与编辑共享一份临时草稿，取消丢弃；查询分页不丢失跨页多选。列表取档案而不是从日志反推。后续 #3 在原列表上展示汇总，不另设账号配置页。
2. **最小投影**：拟在 `backend/internal/server/routes/admin.go` 的现有管理组下提供 `GET/POST /api/v1/admin/upstreams`、`GET/PUT /api/v1/admin/upstreams/:id` 和 `GET /api/v1/admin/upstreams/account-options`。复用现有账号检索的服务与分页，候选只含 ID、名称、必要的消歧信息；新增仅列未分配，编辑另含自身。禁止先把全量账号或凭据发给浏览器再过滤。用户与公开 API 无相关字段。
3. **归属与并发**：按项目 SQL 约定新增供应商表（稳定 ID、名称、规范化唯一键、版本、时间）和独立关联表（账号 ID 唯一、供应商 ID 索引及引用约束）。与 Demo 一致，名称先 trim 并按不区分大小写的键查重。账号别名、平台、URL 均不当外键。无自动回填，未关联的账号仍在原账号页。账号软删除后不提供为新候选，不再按有效关联纳入查询；保留原记录，不阻止原有删除流程。最后一个账号失效时档案仍可见，可选替代账号修复。
4. **写入路径**：管理 handler → service → repository。同一事务内校验版本、固定顺序锁定相关账号、复核存活和归属、更新名称及关系差集并递增版本。用数据库唯一约束兜底，不用覆盖式抢占；重复 ID 不形成重复关联。无效输入拒绝，重名、版本或归属冲突按项目冲突响应处理；异常整体回滚。超时先读回核对，禁用重复提交，不盲目重放。#5 的价格更新必须加入同一事务；旧客户端未传价格不代表清空。
5. **权限**：沿用 `AdminAuthMiddleware`、面板限流和审计，按 `backend/internal/pkg/adminaccess` 的路由与资源边界默认拒绝未授权受限密钥。保留操作主体、对象、结果，审计不记录敏感正文。权限判定不可依赖前端隐藏。

## Risks / Trade-offs

- 当前归属会改变旧周期的查询结果 → 页面注明「按当前关联统计」，移除后刷新关联及报表，不改写历史账单、不承诺还原历史归属。
- 账号显示名重复或被并发删除 → 以 ID 消歧，提交前服务端复核；冲突保留草稿，显式重新加载后再保存。

## Migration Plan

实现时核对 `backend/migrations` 当时最新编号并新增迁移，仅在隔离库验证空库、存量账号与唯一约束；不得修改历史 SQL 或自动在真实实例执行。获准发布时先加表及管理 API，再开菜单。回退先撤入口和写入、后回退后端，保留独立数据，无需恢复用户余额。验收见 [行为规范](specs/upstream-suppliers/spec.md)。
