# 电商生图工作台-保存商品档案与本地项目

## Why

现有 storage.ts 按用户保存草稿、任务和图片，缺少跨套图复用的商品身份和项目。目标是可续作且不污染普通草稿。

关联 Issue：[#13 【电商生图工作台-保存商品档案与本地项目】](https://github.com/durunsong/sub2api/issues/13) · [批次总览 #10 电商生图工作台](https://github.com/durunsong/sub2api/issues/10) · 目标分支 `main`。本 Change 与一个子 Issue 一一对应，不拆分、不合并；依赖：[#12 接入用户端电商创作入口](https://github.com/durunsong/sub2api/issues/12)。

## What Changes

- 在用户电商页“我的项目”复用 features/image-studio/{storage,imageImport,session,taskOwner}.ts 和素材库。支持创建、自动保存、复制、改名、搜索、删除确认、恢复备份和导出。记录品牌、SKU、品类、平台、受众、卖点、主辅图与禁改项；形状、配色、材质、Logo 和文字细节构成商品身份锁，独立于版式风格。按 ID 关联历史/素材，保存计划、技能与模板版本、解析参数和提示词快照，不存密钥。
- 验收范围：/image-studio?tab=ecommerce → 我的项目，新建商品，从本地或素材库导入多图，填写并锁定资料；复制后改单个 SKU，刷新再打开两项目。原商品、复制件与普通图片草稿相互独立，历史仍能打开。
- 异常边界：无图允许概念方案；无效图片、配额不足、旧库升级失败、共享素材缺失须提示并保留可恢复内容，不能误删共用原图。沿用用户隔离和跨窗口写入保护，不做服务端存储。

## Capabilities

### New Capabilities
- `image-studio-ecommerce-projects`：本 Change 引入的单一用户可观察行为。

### Modified Capabilities
- 无。已有图片/视频工作台能力由独立既有 Change 覆盖，本项不重写历史规格。

## Impact

- 涉及模块：`features/image-studio/storage.ts、imageImport.ts、session.ts、taskOwner.ts、素材库`。
- 复用既有记录：`openspec/changes/add-image-studio、persist-image-studio-session 的 IndexedDB、账号隔离和写入生命周期`。
- 前置 Change：[#12 接入用户端电商创作入口](https://github.com/durunsong/sub2api/issues/12)。最终整批 E2E 责任归属：[#27 复核成图并交付整套素材](https://github.com/durunsong/sub2api/issues/27)；本项仅运行自身模块回归，跨 Change 验收由 #27 承担。
- 不改管理端、不引入密钥/第二套队列/新的付费服务、不在服务端持久化创作内容；确需调整用户工作流时维持兼容并按既有授权、审核、计费与隐私约束。
