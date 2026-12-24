# 设计：image-studio-loading-feedback

## Context

参见 proposal。目标分支 `main`；子 Issue [#11](https://github.com/durunsong/sub2api/issues/11)，总览 [#10](https://github.com/durunsong/sub2api/issues/10)。前置依赖：无。

## Goals / Non-Goals

- Goals：实现该 Issue 的可独立交付行为、异常恢复和自动化验收；复用模块：`prompt-library/PromptLibraryDialog.vue、image-studio/components/BlobImage.vue、ImagePreview、ResultBatch 及共享视频封面`。
- Non-Goals：实现其他子 Issue 的能力；调整管理员设置、重复配置生成端点/密钥、引入新生成服务或扩大服务端内容存储。

## Decisions

1. **沿现有工作台接线。** 复用提示词库占位、BlobImage URL 生命周期及 GenerationPending；按图源标识状态，成功解码后移除骨架，失败仅重载媒体资源。骨架保持尺寸稳定、无图是静态占位，遵守减少动态效果和离屏暂停。。替代方案是建立平行页面/存储/队列；拒绝原因是它会造成授权、草稿或并发行为分裂。
2. **将失败与业务状态分开处理。** 快速换源忽略旧回调并释放对象 URL；坏图单项重试只重载资源，不重送付费任务。后台和离屏停止动画，减少动态效果偏好下静态显示。。保持现有能力可读、可恢复；只有明确确认的请求才触发付费操作。
3. **以行为测试固定边界。** 验收输入从 Issue 核心流程提取：登录进入 /image-studio，准备慢响应、缓存图、空封面、损坏图和本地历史。打开提示词库，搜索、切换分类、加载更多并放大；返回批次和素材库。仅未就绪图片显示骨架，已就绪项与滚动位置保持稳定。。测试使用现有 Vitest/Go/E2E 入口和 mock，不产生真实收费调用。
4. **本地数据和兼容。** openspec/changes/polish-media-studio 与 add-image-studio 的图片预览、提示词库记录；按需复用，不改历史数据格式；任何新增本地数据具版本迁移、账号隔离和可恢复策略。

## Risks / Trade-offs

- 快速换源忽略旧回调并释放对象 URL；坏图单项重试只重载资源，不重送付费任务。后台和离屏停止动画，减少动态效果偏好下静态显示。 → 为每种失败定义确定状态、保留旧数据/资源的动作及可人工重试的边界。
- 前置能力尚未合入 → 按依赖顺序实现；当前 Change 只消费明确接口，不复制依赖实现。
- `从 frontend/src/features/prompt-library/PromptLibraryDialog.vue 和 image-studio/components/BlobImage.vue 提取可复用状态；覆盖列表首屏、筛选、追加、懒加载、详情，以及历史、批次、素材/分类、参考图、预览、工作流与共享视频选图封面。为后续电商卡片提供同一组件。按` → 拆出专属测试并保留 #27 做整链验收。

## Migration Plan

无服务端数据迁移或部署步骤。先新增兼容数据/接口和定向回归，再开放用户入口；若失败，关闭新增入口/停新派发，保留已有本地数据及已提交任务查询。按 Issue 中确认的边界回退。
