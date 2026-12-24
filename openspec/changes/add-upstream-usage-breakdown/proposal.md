# 同页分组、用量矩阵与来源反查

[批次 #1 上游管理](https://github.com/durunsong/sub2api/issues/1) · [#4 【上游管理-展示账号及模型消耗明细】](https://github.com/durunsong/sub2api/issues/4) · 目标分支：`main`（核对基线 `7a0f90218`）

## Why

仅有供应商总量无法回答「哪个账号用了哪种模型」。需要在不丢失筛选条件的情况下从汇总定位到交叉明细。

## What Changes

- 在同一张表切换按上游、账号、实际出站模型分组；支持排序、全量合计、行内展开和精确数值。
- 按上游展开账号 × 模型矩阵，按账号看模型，按模型反查上游和账号，核对输入、输出及缓存。
- 不新增菜单、独立详情页、导出中心、账号增删改或价格计算。

## Capabilities

### New Capabilities

- `upstream-usage-breakdown`: 同页分组、用量矩阵与来源反查。

### Modified Capabilities

无。沿用已有能力，不替换已归档的规范。

## Impact

沿用统一查询契约和上游页状态；扩展 Go 查询与 Vue 明细表，不另建持久化事实表。

- 前置：[#3](https://github.com/durunsong/sub2api/issues/3) `add-upstream-usage-overview`。
- 验收：本项交付组件与接口测试；全链路 E2E 由 [#5](https://github.com/durunsong/sub2api/issues/5) `add-upstream-purchase-estimates` 负责。
