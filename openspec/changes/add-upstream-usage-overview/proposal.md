# 供应商用量概览与统一筛选

[批次 #1 上游管理](https://github.com/durunsong/sub2api/issues/1) · [#3 【上游管理-统计多维度用量与趋势】](https://github.com/durunsong/sub2api/issues/3) · 目标分支：`main`（核对基线 `7a0f90218`）

## Why

一家公司可以转发多个厂商的模型，现有账号与使用记录页不能按采购归属联动统计。管理员需要在同一周期、同一筛选集上比较请求和 Token。

## What Changes

- 在既有上游单页增加周期、供应商、模型厂商与账号名或出站模型名组合筛选。显示上游汇总、总 Token、请求量、趋势及可点击的厂商占比。
- 复用已落库用量和实际出站模型维度，按当前归属集合查询；未知模型不丢量，空集合不放宽查询。
- 不修改仪表盘、日志写入、实际计费与旧统计接口，不在本项实现交叉明细或成本。

## Capabilities

### New Capabilities

- `upstream-usage-overview`: 供应商用量概览与统一筛选。

### Modified Capabilities

无。沿用已有能力，不替换已归档的规范。

## Impact

新增管理员只读查询，复用 `usage_logs`、站点时间及 Vue 图表组件。关注查询计划、权限、跨日和切换筛选时的一致性。

- 前置：[#2](https://github.com/durunsong/sub2api/issues/2) `add-upstream-suppliers`。
- 验收：本项交付组件与接口测试；全链路 E2E 由 [#5](https://github.com/durunsong/sub2api/issues/5) `add-upstream-purchase-estimates` 负责。
