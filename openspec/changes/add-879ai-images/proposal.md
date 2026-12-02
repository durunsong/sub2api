# 879AI 非 GPT 图片模型接入

## Why
图片网关拒绝供应商公开的 Nano Banana、Seedream、Midjourney 模型名称，后台手工添加工作台选项仍返回 400。用户要求九个非 GPT 生图模型能在工作台生成，使用分组配置的售价，并且用户侧不展示供应商名称、账号信息或成本倍率。

## Scope
沿用 OpenAI API-key Images 协议，增加精确模型识别、工作台能力和 Midjourney 按请求结算。后台按 Nano Banana / Seedream / Midjourney 三个系列拆分账号及分组。保留现有 GPT、授权、审核、隐私、SSRF 和计费路径。

不接入 GPT 或视频，不扩张参考图资源上限，不新增依赖、迁移或凭据存储方式。
