# 电商生图工作台-构建可审核的技能更新包

## Why

只有内置目录无法持续吸收上游新增和修订。目标是将两处参考源的变化转成可审核、可验证的版本包。

关联 Issue：[#15 【电商生图工作台-构建可审核的技能更新包】](https://github.com/durunsong/sub2api/issues/15) · [批次总览 #10 电商生图工作台](https://github.com/durunsong/sub2api/issues/10) · 目标分支 `main`。本 Change 与一个子 Issue 一一对应，不拆分、不合并；依赖：[#14 内置技能目录与场景模板](https://github.com/durunsong/sub2api/issues/14)。

## What Changes

- 维护侧在仓库工具/现有发布流程增加显式检查与构建入口；分别跟踪场景源、技能源的提交、许可证和适配版本。输出新增、删除、重命名、参数和资源差异，人工审核授权与兼容性后生成声明式清单、资源包、摘要、签名、变更日志、最低客户端要求与回退指针。沿用受信发布或静态分发位置，不加管理端、常驻服务或客户端任意源。
- 验收范围：维护者以已锁定基线和包含新样式、新技能及删除项的本地夹具运行检查，审阅差异后构建候选包。相同输入生成一致的内容摘要；受支持声明可独立更新，算法、脚本、新交互或协议变化标为需客户端升级。
- 异常边界：未授权内容、冲突 ID、越界路径、超限资源、断链、不可验证来源或不兼容格式阻断发布，旧版本仍有效。绝不执行上游 Python/JS/Shell，不将签名私钥入库。

## Capabilities

### New Capabilities
- `image-studio-ecommerce-skill-pack`：本 Change 引入的单一用户可观察行为。

### Modified Capabilities
- 无。已有图片/视频工作台能力由独立既有 Change 覆盖，本项不重写历史规格。

## Impact

- 涉及模块：`维护脚本/清单验证工具及既有发布资源流程；不增管理端 API`。
- 复用既有记录：`openspec/changes/add-image-studio 的仓库发布约定；与本批 14/16 的技能声明契约`。
- 前置 Change：[#14 内置技能目录与场景模板](https://github.com/durunsong/sub2api/issues/14)。最终整批 E2E 责任归属：[#27 复核成图并交付整套素材](https://github.com/durunsong/sub2api/issues/27)；本项仅运行自身模块回归，跨 Change 验收由 #27 承担。
- 不改管理端、不引入密钥/第二套队列/新的付费服务、不在服务端持久化创作内容；确需调整用户工作流时维持兼容并按既有授权、审核、计费与隐私约束。
