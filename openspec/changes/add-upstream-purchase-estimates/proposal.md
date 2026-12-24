# 采购价维护、可信点数试算与覆盖状态

[批次 #1 上游管理](https://github.com/durunsong/sub2api/issues/1) · [#5 【上游管理-维护采购价格与核算消耗成本】](https://github.com/durunsong/sub2api/issues/5) · 目标分支：`main`（核对基线 `7a0f90218`）

## Why

账号统计价、用户扣费和上游倍率并不等于人民币采购成本。管理员需要在有可信消耗点数的范围内估算成本，并能看出哪些数据缺失。

## What Changes

- 在原弹窗内选填实付人民币金额及含赠送的到账点数，关联与价格一起保存。展示单价、当前周期试算及报表中的成本指标。
- 仅对同单位且可追溯的扣点换算；支持免费、未定价、缺少消耗点数和部分覆盖。按最新配置复算，不按 Token 分摊。
- 承担批次真实前后端 E2E。不做采购流水、自动充值、余额对账、利润、告警、实际结算或新增外部采集。

## Capabilities

### New Capabilities

- `upstream-purchase-estimates`: 采购价维护、可信点数试算与覆盖状态。

### Modified Capabilities

无。沿用已有能力，不替换已归档的规范。

## Impact

扩展供应商配置存储、管理端写入及查询投影、趋势与明细 UI。保持用户接口、渠道定价、调度、倍率探测、历史账单和模型广场不变。

- 前置：[#2](https://github.com/durunsong/sub2api/issues/2) `add-upstream-suppliers`、[#3](https://github.com/durunsong/sub2api/issues/3) `add-upstream-usage-overview`、[#4](https://github.com/durunsong/sub2api/issues/4) `add-upstream-usage-breakdown`。
- 验收：本 Change 负责 [#5](https://github.com/durunsong/sub2api/issues/5) 完整 E2E，须待全部前置交付后实跑。
