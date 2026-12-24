# 设计：image-studio-ecommerce-projects

## Context

参见 proposal。目标分支 `main`；子 Issue [#13](https://github.com/durunsong/sub2api/issues/13)，总览 [#10](https://github.com/durunsong/sub2api/issues/10)。前置依赖：[#12 接入用户端电商创作入口](https://github.com/durunsong/sub2api/issues/12)。

## Goals / Non-Goals

- Goals：实现该 Issue 的可独立交付行为、异常恢复和自动化验收；复用模块：`features/image-studio/storage.ts、imageImport.ts、session.ts、taskOwner.ts、素材库`。
- Non-Goals：实现其他子 Issue 的能力；调整管理员设置、重复配置生成端点/密钥、引入新生成服务或扩大服务端内容存储。

## Decisions

1. **沿现有工作台接线。** 在现有按用户隔离 IndexedDB 增加版本化电商项目/商品资料表，使用稳定 ID 引用原历史和素材；删除项目不级联删共享原图，复制时生成新 ID，备份可恢复。。替代方案是建立平行页面/存储/队列；拒绝原因是它会造成授权、草稿或并发行为分裂。
2. **将失败与业务状态分开处理。** 无图允许概念方案；无效图片、配额不足、旧库升级失败、共享素材缺失须提示并保留可恢复内容，不能误删共用原图。沿用用户隔离和跨窗口写入保护，不做服务端存储。。保持现有能力可读、可恢复；只有明确确认的请求才触发付费操作。
3. **以行为测试固定边界。** 验收输入从 Issue 核心流程提取：/image-studio?tab=ecommerce → 我的项目，新建商品，从本地或素材库导入多图，填写并锁定资料；复制后改单个 SKU，刷新再打开两项目。原商品、复制件与普通图片草稿相互独立，历史仍能打开。。测试使用现有 Vitest/Go/E2E 入口和 mock，不产生真实收费调用。
4. **本地数据和兼容。** openspec/changes/add-image-studio、persist-image-studio-session 的 IndexedDB、账号隔离和写入生命周期；按需复用，不改历史数据格式；任何新增本地数据具版本迁移、账号隔离和可恢复策略。

## Risks / Trade-offs

- 无图允许概念方案；无效图片、配额不足、旧库升级失败、共享素材缺失须提示并保留可恢复内容，不能误删共用原图。沿用用户隔离和跨窗口写入保护，不做服务端存储。 → 为每种失败定义确定状态、保留旧数据/资源的动作及可人工重试的边界。
- 前置能力尚未合入 → 按依赖顺序实现；当前 Change 只消费明确接口，不复制依赖实现。
- `在用户电商页“我的项目”复用 features/image-studio/{storage,imageImport,session,taskOwner}.ts 和素材库。支持创建、自动保存、复制、改名、搜索、删除确认、恢复备份和导出。记录品牌、SKU、品类、平台、受众、卖点、主辅图与禁改项；形状、配色、材质、Logo 和文字细节构成商品身份锁，独立于版式风格` → 拆出专属测试并保留 #27 做整链验收。

## Migration Plan

无服务端数据迁移或部署步骤。先新增兼容数据/接口和定向回归，再开放用户入口；若失败，关闭新增入口/停新派发，保留已有本地数据及已提交任务查询。按 Issue 中确认的边界回退。
