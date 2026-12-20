## Why

现有 `/image-studio?tab=video` 能生成单条视频，无法把同一剧本、角色、镜头和配音组织成一集可剪辑的成片。这次按用户能完成的制作流程对齐，而不是复制 ArcReel 的界面和供应商数量。

## What Changes

- 保留默认快速创作，在视频 Tab 增加专业创作。图片 Tab、现有视频会话、已提交任务和收费行为保持不变。
- 必须覆盖项目与分集、剧本和 AI 规划、角色/场景/道具版本、分镜图与参考生视频、批量任务与重做、配音与时间线、MP4 与剪映草稿，以及项目用量核对。具体通过条件见 [验收规格](specs/video-production/spec.md)。
- 基准用例：一份两集短剧剧本，两集共用一个角色，第一集至少三个镜头。重做其中一镜，给旁白配音，调整镜头顺序和入出点后导出第一集；第二集和旧版素材不变。刷新不产生额外费用。
- 不要求复刻全部模型、插件市场、第三方 Agent 运行时、云素材市场或国际版 CapCut。剪映草稿不能用素材压缩包或自定义工程 JSON 替代。

## Capabilities

### New Capabilities
- `video-production`: 在现有授权与计费范围内进行多镜头短片制作。

### Modified Capabilities
- 无。沿用现有视频工作台本地内容约束；若选择服务端存储，须先明确修改范围和保留期限，再修订规格。

## Impact

涉及 Vue 视频工作台、用户隔离存储、Go 私有工作台接口、文本/图片/视频/语音网关、审计和用量核对。不自动安装依赖、不引入上游服务、不执行迁移或真实付费任务。实现范围与实际证据见[验证记录](verification.md)。

对照基线：[ArcReel 创作流程](https://github.com/ArcReel/ArcReel/blob/36ab53c080e1481294b6f2b24610db80268dc92e/website/docs/guide/workflows.md) · [剪映导出](https://github.com/ArcReel/ArcReel/blob/36ab53c080e1481294b6f2b24610db80268dc92e/website/docs/guide/jianying-export.md) · [现有视频规格](../add-video-studio/specs/video-studio/spec.md)。

## 工作流复核
依据 ArcReel 的项目模式、分集原文、资产版本和分镜审核顺序，修正多建分集、重复建资产、无图提交与暂停后仍等待轮询的问题。保留手工制作、旧项目兼容和原有本地内容边界。
