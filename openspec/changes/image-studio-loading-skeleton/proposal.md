# 电商生图工作台-补齐图片加载骨架与失败重试

## Why

提示词库初次加载已有静态占位，单张封面和本地图片的加载反馈却不一致。目标是让等待、无图和失败可区分，不改变生成状态。

关联 Issue：[#11 【电商生图工作台-补齐图片加载骨架与失败重试】](https://github.com/durunsong/sub2api/issues/11) · [批次总览 #10 电商生图工作台](https://github.com/durunsong/sub2api/issues/10) · 目标分支 `main`。本 Change 与一个子 Issue 一一对应，不拆分、不合并；依赖：无。

## What Changes

- 从 frontend/src/features/prompt-library/PromptLibraryDialog.vue 和 image-studio/components/BlobImage.vue 提取可复用状态；覆盖列表首屏、筛选、追加、懒加载、详情，以及历史、批次、素材/分类、参考图、预览、工作流与共享视频选图封面。为后续电商卡片提供同一组件。按比例预留尺寸，加载扫光、解码后淡入；缓存命中不闪，缺封面静态占位。保留 GenerationPending、遮罩、选择和原图操作。
- 验收范围：登录进入 /image-studio，准备慢响应、缓存图、空封面、损坏图和本地历史。打开提示词库，搜索、切换分类、加载更多并放大；返回批次和素材库。仅未就绪图片显示骨架，已就绪项与滚动位置保持稳定。
- 异常边界：快速换源忽略旧回调并释放对象 URL；坏图单项重试只重载资源，不重送付费任务。后台和离屏停止动画，减少动态效果偏好下静态显示。

## Capabilities

### New Capabilities
- `image-studio-loading-feedback`：本 Change 引入的单一用户可观察行为。

### Modified Capabilities
- 无。已有图片/视频工作台能力由独立既有 Change 覆盖，本项不重写历史规格。

## Impact

- 涉及模块：`prompt-library/PromptLibraryDialog.vue、image-studio/components/BlobImage.vue、ImagePreview、ResultBatch 及共享视频封面`。
- 复用既有记录：`openspec/changes/polish-media-studio 与 add-image-studio 的图片预览、提示词库记录`。
- 前置 Change：无。最终整批 E2E 责任归属：[#27 复核成图并交付整套素材](https://github.com/durunsong/sub2api/issues/27)；本项负责加载状态专项 E2E；最终整批由 #27 汇总。
- 不改管理端、不引入密钥/第二套队列/新的付费服务、不在服务端持久化创作内容；确需调整用户工作流时维持兼容并按既有授权、审核、计费与隐私约束。
