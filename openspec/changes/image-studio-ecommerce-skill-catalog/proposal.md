# 电商生图工作台-内置技能目录与场景模板

## Why

现有提示词库和工作流不具备电商参数、场景变体或技能版本。建立离线可用的声明式目录，功能对齐两份基线而不是只展示名称。

关联 Issue：[#14 【电商生图工作台-内置技能目录与场景模板】](https://github.com/durunsong/sub2api/issues/14) · [批次总览 #10 电商生图工作台](https://github.com/durunsong/sub2api/issues/10) · 目标分支 `main`。本 Change 与一个子 Issue 一一对应，不拆分、不合并；依赖：[#11 补齐图片加载骨架与失败重试](https://github.com/durunsong/sub2api/issues/11)、[#12 接入用户端电商创作入口](https://github.com/durunsong/sub2api/issues/12)。

## What Changes

- 新增用户电商目录适配层，复用 PromptLibraryDialog 与图片加载组件。按 [ecom-details-image 基线](https://github.com/liangdabiao/ecom-details-image/tree/fb502cca8d7bf06b8dd110be505986a24d4ebf0d) 覆盖 25 场景、88 个样式变体：白底、生活、平铺、微距、横幅、社交、UGC、模特、对比、包装、信息图、创意、尺寸、多商品、直播、试穿、爆炸、隐形人台、多角度、杂志、节日、奢品、设备样机、店铺、运动。支持品类推荐、实拍约束、搜索筛选、收藏、最近、多选和自定义。按[文章](https://juejin.cn/post/7692059206256443401)与[技能源](https://github.com/xianyu110/ecommerce-image-skills/tree/f4566fdc812584425728862ad8e08c90883d81ee)登记 1 个编排技能和 11 个独立技能，稳定 ID、版本、来源、参数、输入输出、能力要求、依赖和本地处理器映射。具体工具分项交付，未接入项明示不可运行。
- 验收范围：/image-studio?tab=ecommerce → 场景模板/技能库；断网使用内置包，选择品类、检索并多选变体，预览参数与提示词，收藏后重开。能区分推荐理由和实际选择，不自动调用模型。
- 异常边界：许可未确认不搬运原文、脚本、图片；采用独立实现。重复 ID、引用丢失、循环依赖或未知处理器不能默默执行。无封面不永久加载。

## Capabilities

### New Capabilities
- `image-studio-ecommerce-skill-catalog`：本 Change 引入的单一用户可观察行为。

### Modified Capabilities
- 无。已有图片/视频工作台能力由独立既有 Change 覆盖，本项不重写历史规格。

## Impact

- 涉及模块：`PromptLibraryDialog、用户电商 skill/template adapter、现有本地资源目录`。
- 复用既有记录：`openspec/changes/add-image-studio 与 polish-media-studio 的提示词库选择和缓存模式`。
- 前置 Change：[#11 补齐图片加载骨架与失败重试](https://github.com/durunsong/sub2api/issues/11)、[#12 接入用户端电商创作入口](https://github.com/durunsong/sub2api/issues/12)。最终整批 E2E 责任归属：[#27 复核成图并交付整套素材](https://github.com/durunsong/sub2api/issues/27)；本项仅运行自身模块回归，跨 Change 验收由 #27 承担。
- 不改管理端、不引入密钥/第二套队列/新的付费服务、不在服务端持久化创作内容；确需调整用户工作流时维持兼容并按既有授权、审核、计费与隐私约束。
