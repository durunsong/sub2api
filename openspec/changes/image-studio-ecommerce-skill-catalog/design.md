# 设计：image-studio-ecommerce-skill-catalog

## Context

参见 proposal。目标分支 `main`；子 Issue [#14](https://github.com/durunsong/sub2api/issues/14)，总览 [#10](https://github.com/durunsong/sub2api/issues/10)。前置依赖：[#11 补齐图片加载骨架与失败重试](https://github.com/durunsong/sub2api/issues/11)、[#12 接入用户端电商创作入口](https://github.com/durunsong/sub2api/issues/12)。

## Goals / Non-Goals

- Goals：实现该 Issue 的可独立交付行为、异常恢复和自动化验收；复用模块：`PromptLibraryDialog、用户电商 skill/template adapter、现有本地资源目录`。
- Non-Goals：实现其他子 Issue 的能力；调整管理员设置、重复配置生成端点/密钥、引入新生成服务或扩大服务端内容存储。

## Decisions

1. **沿现有工作台接线。** 内置离线基线采用稳定 skill ID、版本化声明和已审核本地 processor 映射；目录数据与算法实现分离。不复制来源的脚本、图片或未核许可原文。。替代方案是建立平行页面/存储/队列；拒绝原因是它会造成授权、草稿或并发行为分裂。
2. **将失败与业务状态分开处理。** 许可未确认不搬运原文、脚本、图片；采用独立实现。重复 ID、引用丢失、循环依赖或未知处理器不能默默执行。无封面不永久加载。。保持现有能力可读、可恢复；只有明确确认的请求才触发付费操作。
3. **以行为测试固定边界。** 验收输入从 Issue 核心流程提取：/image-studio?tab=ecommerce → 场景模板/技能库；断网使用内置包，选择品类、检索并多选变体，预览参数与提示词，收藏后重开。能区分推荐理由和实际选择，不自动调用模型。。测试使用现有 Vitest/Go/E2E 入口和 mock，不产生真实收费调用。
4. **本地数据和兼容。** openspec/changes/add-image-studio 与 polish-media-studio 的提示词库选择和缓存模式；按需复用，不改历史数据格式；任何新增本地数据具版本迁移、账号隔离和可恢复策略。

## Risks / Trade-offs

- 许可未确认不搬运原文、脚本、图片；采用独立实现。重复 ID、引用丢失、循环依赖或未知处理器不能默默执行。无封面不永久加载。 → 为每种失败定义确定状态、保留旧数据/资源的动作及可人工重试的边界。
- 前置能力尚未合入 → 按依赖顺序实现；当前 Change 只消费明确接口，不复制依赖实现。
- `新增用户电商目录适配层，复用 PromptLibraryDialog 与图片加载组件。按 [ecom-details-image 基线](https://github.com/liangdabiao/ecom-details-image/tree/fb502cca8d7bf06b8dd110be505986a24d4ebf0d) 覆盖 25 场景、88 个样` → 拆出专属测试并保留 #27 做整链验收。

## Migration Plan

无服务端数据迁移或部署步骤。先新增兼容数据/接口和定向回归，再开放用户入口；若失败，关闭新增入口/停新派发，保留已有本地数据及已提交任务查询。按 Issue 中确认的边界回退。
