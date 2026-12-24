# 设计：image-studio-ecommerce-entry

## Context

参见 proposal。目标分支 `main`；子 Issue [#12](https://github.com/durunsong/sub2api/issues/12)，总览 [#10](https://github.com/durunsong/sub2api/issues/10)。前置依赖：无。

## Goals / Non-Goals

- Goals：实现该 Issue 的可独立交付行为、异常恢复和自动化验收；复用模块：`views/user/MediaStudioView.vue、ImageStudioView.vue 插槽、video-studio/components/StudioTabs.vue、路由及本地化资源`。
- Non-Goals：实现其他子 Issue 的能力；调整管理员设置、重复配置生成端点/密钥、引入新生成服务或扩大服务端内容存储。

## Decisions

1. **沿现有工作台接线。** 共享 Tab 组件仅通过用户端 opt-in 增加电商项；路由明确识别 ecommerce，保留默认 image/video 规范化和会话实例。管理端不传 opt-in，原双 Tab 行为不变。。替代方案是建立平行页面/存储/队列；拒绝原因是它会造成授权、草稿或并发行为分裂。
2. **将失败与业务状态分开处理。** 未知 tab 回退到默认图片，保留无参数图片入口和既有视频链接。共享组件默认仍两项；/admin/image-studio 不出现电商或新增配置。。保持现有能力可读、可恢复；只有明确确认的请求才触发付费操作。
3. **以行为测试固定边界。** 验收输入从 Issue 核心流程提取：登录用户已有普通图片草稿和视频设置；访问 /image-studio?tab=ecommerce，切换工作区、打开下拉、全屏后返回原页并刷新深链。电商页可直达，普通草稿与任务不被清空。。测试使用现有 Vitest/Go/E2E 入口和 mock，不产生真实收费调用。
4. **本地数据和兼容。** openspec/changes/add-image-studio 与 add-video-studio 的路由、Tab 和全屏行为；按需复用，不改历史数据格式；任何新增本地数据具版本迁移、账号隔离和可恢复策略。

## Risks / Trade-offs

- 未知 tab 回退到默认图片，保留无参数图片入口和既有视频链接。共享组件默认仍两项；/admin/image-studio 不出现电商或新增配置。 → 为每种失败定义确定状态、保留旧数据/资源的动作及可人工重试的边界。
- 前置能力尚未合入 → 按依赖顺序实现；当前 Change 只消费明确接口，不复制依赖实现。
- `在 frontend/src/views/user/MediaStudioView.vue、ImageStudioView.vue 插槽和 features/video-studio/components/StudioTabs.vue 中按用户端显式开启第三项，顺序为图片创作、【电商创作】、视频创作。复用全屏、懒加载、Esc 和现有语言资源。电商内默认智能套` → 拆出专属测试并保留 #27 做整链验收。

## Migration Plan

无服务端数据迁移或部署步骤。先新增兼容数据/接口和定向回归，再开放用户入口；若失败，关闭新增入口/停新派发，保留已有本地数据及已提交任务查询。按 Issue 中确认的边界回退。
