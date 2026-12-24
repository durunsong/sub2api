# 单页查询与统计口径

## Context

[总览 #1](https://github.com/durunsong/sub2api/issues/1) · [本项 #3](https://github.com/durunsong/sub2api/issues/3) · `main`。依赖 `add-upstream-suppliers`；#4、#5 消费相同过滤集，完整 E2E 归 `add-upstream-purchase-estimates`。

`/admin/usage` 的 `UsageView.vue` 已区分 requested、upstream 与 mapping，默认请求维度并非本页所需。现有 `/api/v1/admin/usage/stats`、`/dashboard/trend` 和 `/dashboard/models`（后两者同一管理前缀）可参照，但不能拼接多个单账号请求，各次窗口、归属与分页可能不同。

## Goals / Non-Goals

**目标**：一次筛选定义供总览、分组、趋势、厂商、交叉明细和后续成本复用。**非目标**：修改原仪表盘和计费、重新解析历史请求正文、建立第二套日志或在线探测厂商。

## Decisions

1. **查询入口**：拟在 #2 管理组下新增 `GET /api/v1/admin/upstreams/usage`。接收 `days`（默认 30）、可选 `supplier_id`、`vendor`、`q`；#4 扩展分组、排序和分页。校验枚举、ID、搜索长度，参数化匹配、转义通配符。返回窗口信息、同筛选集的总量、按时间桶及厂商汇总和按上游行。UI 传筛选，不传可信账号集合。未授权者在查数前拒绝，响应不含密钥、请求正文或用户详情。
2. **时间**：沿用 `backend/internal/handler/admin/account_handler.go` 的 `GetStats` 及 `internal/pkg/timezone`。一次取站点当前时间，由当日零时按日历加减得 `[今天减(days−1)天, 明天)`，数据库参数用同一对绝对时刻。桶按站点时区排列，夏令时按真实小时区分，不强造 24 桶。参考既有 `improve-first-request` 的本地日隔离；首版不新增共享结果缓存，刷新和跨本地日重新查询。
3. **数据集**：按 #2 当前有效关系连接 `usage_logs.account_id`，不连接可重复的账号分组。供应商显式为空集时返回空，不省略条件。先限时段及范围，再在账号名称、出站名上做去空格和大小写规范化的包含搜索。复用 `backend/internal/repository/usage_log_repo_trend.go` 的 `resolveModelDimensionExpressionWithAlias` 与 `ModelSourceUpstream`：`COALESCE(NULLIF(TRIM(upstream_model), ''), model)`。保留原出站名作为分组键，搜索规范化不合并版本。过往不同别名不重算映射。
4. **厂商**：从去重的出站模型集合按可信模型标识确定归属；初始覆盖 GPT、Claude、Gemini 等明确系列，模糊、冲突归未识别。后端提供统一厂商键给统计与过滤；`frontend/src/components/common/ModelIcon.vue` 仅作展示和图标回退，不能让图标或账号平台决定归属。管理端保留真实平台，不改用户侧 Kiro 别名。
5. **聚合**：沿用 `GetModelStatsWithFiltersBySource` 的 `COUNT(*)` 与 `service.UsageLog.TotalTokens()` 四项求和，使用宽整数。与其他统计的 `actual_cost > 0` 成功代理明确区分；无价、零消费、失败占位、纯按图记录都按命中日志计请求，不递加 Kiro credits 或 TTL 子桶。参考 `GetUsageTrendWithFilters`，公共过滤谓词在数据库按需分组；需要多条读取时使用同一只读一致快照。全量合计不来自当页。厂商筛选在分组分页前生效，不向浏览器下发原始日志。
6. **界面**：复用 `frontend/src/components/admin/usage/UsageFilters.vue` 的交互和 `components/charts/TokenUsageTrend.vue` 的图表能力，适配两指标、厂商条及点选取消。#2 的档案维护数据独立于报表是否命中。选择上游、变更搜索或保存关系后清理下钻和失效结果，以取消或序号防旧请求覆盖，失败就地重试。

## Risks / Trade-offs

- 多账号日志量大 → 固定四种窗口，按实际计划检查时间/账号索引及查询次数，禁止 N+1；不预设新索引或迁移。
- 分类歧义与四舍五入 → 未识别单列，返回原始计数再格式化；测试比较精确总量而非缩写或百分比相加。

## Migration Plan

先提供只读接口，再启用同页概览。隔离库对照旧模型统计与 [验收场景](specs/upstream-usage-overview/spec.md)，回退先撤新图表再停新增查询，#2 档案和原报表保持可用。无历史改写。
