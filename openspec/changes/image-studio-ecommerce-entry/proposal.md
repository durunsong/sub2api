# 电商生图工作台-接入用户端电商创作入口

## Why

/image-studio 的 MediaStudioView.vue 只在图片和视频间切换；StudioTabs.vue 亦用于管理端。新增用户入口而不改变原有两种创作模式。

关联 Issue：[#12 【电商生图工作台-接入用户端电商创作入口】](https://github.com/durunsong/sub2api/issues/12) · [批次总览 #10 电商生图工作台](https://github.com/durunsong/sub2api/issues/10) · 目标分支 `main`。本 Change 与一个子 Issue 一一对应，不拆分、不合并；依赖：无。

## What Changes

- 在 frontend/src/views/user/MediaStudioView.vue、ImageStudioView.vue 插槽和 features/video-studio/components/StudioTabs.vue 中按用户端显式开启第三项，顺序为图片创作、【电商创作】、视频创作。复用全屏、懒加载、Esc 和现有语言资源。电商内默认智能套图，另设专业工具、场景模板、批量处理、图片工具箱及技能库/我的项目/素材库入口。分模块接入，未就绪态不得伪装成功。下拉统一轻边框、克制青绿选态、比例图示、键盘焦点和窄屏适配。
- 验收范围：登录用户已有普通图片草稿和视频设置；访问 /image-studio?tab=ecommerce，切换工作区、打开下拉、全屏后返回原页并刷新深链。电商页可直达，普通草稿与任务不被清空。
- 异常边界：未知 tab 回退到默认图片，保留无参数图片入口和既有视频链接。共享组件默认仍两项；/admin/image-studio 不出现电商或新增配置。

## Capabilities

### New Capabilities
- `image-studio-ecommerce-entry`：本 Change 引入的单一用户可观察行为。

### Modified Capabilities
- 无。已有图片/视频工作台能力由独立既有 Change 覆盖，本项不重写历史规格。

## Impact

- 涉及模块：`views/user/MediaStudioView.vue、ImageStudioView.vue 插槽、video-studio/components/StudioTabs.vue、路由及本地化资源`。
- 复用既有记录：`openspec/changes/add-image-studio 与 add-video-studio 的路由、Tab 和全屏行为`。
- 前置 Change：无。最终整批 E2E 责任归属：[#27 复核成图并交付整套素材](https://github.com/durunsong/sub2api/issues/27)；本项负责用户导航专项 E2E；最终整批由 #27 汇总。
- 不改管理端、不引入密钥/第二套队列/新的付费服务、不在服务端持久化创作内容；确需调整用户工作流时维持兼容并按既有授权、审核、计费与隐私约束。
