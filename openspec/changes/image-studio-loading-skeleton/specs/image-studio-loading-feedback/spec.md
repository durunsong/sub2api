# image-studio-loading-feedback

## ADDED Requirements

### Requirement: 电商生图工作台-补齐图片加载骨架与失败重试
系统 MUST 提供该 Issue 定义的用户可观察能力，并满足范围：从 frontend/src/features/prompt-library/PromptLibraryDialog.vue 和 image-studio/components/BlobImage.vue 提取可复用状态；覆盖列表首屏、筛选、追加、懒加载、详情，以及历史、批次、素材/分类、参考图、预览、工作流与共享视频选图封面。为后续电商卡片提供同一组件。按比例预留尺寸，加载扫光、解码后淡入；缓存命中不闪，缺封面静态占位。保留 GenerationPending、遮罩、选择和原图操作。

#### Scenario: 通过真实入口完成主要流程
- **WHEN** 用户执行：登录进入 /image-studio，准备慢响应、缓存图、空封面、损坏图和本地历史。打开提示词库，搜索、切换分类、加载更多并放大；返回批次和素材库。仅未就绪图片显示骨架，已就绪项与滚动位置保持稳定。
- **THEN** 系统返回该流程预期结果，保留已确认输入、版本及原有工作台状态；只在用户明确触发并确认时进行计费调用。

#### Scenario: 处理关键失败且不扩大副作用
- **WHEN** 遇到：快速换源忽略旧回调并释放对象 URL；坏图单项重试只重载资源，不重送付费任务。后台和离屏停止动画，减少动态效果偏好下静态显示。
- **THEN** 系统明确呈现该项失败或待确认状态，保留可恢复数据；不得越权、覆盖旧成功结果或自动重放未知付费请求。

#### Scenario: 与现有图片/视频工作台兼容
- **WHEN** 用户从 `/image-studio`、现有图片/视频 Tab、队列或历史继续使用已有流程
- **THEN** 新功能只影响其所属电商 Change，原入口、授权、历史和已确认收费语义保持兼容；管理端不新增电商配置。

#### Scenario: 独立专项验收
- **WHEN** 使用 mock/本地隔离数据执行本 Change 测试
- **THEN** 覆盖：扩展 PromptLibraryDialog.spec.ts 与 BlobImage 测试，覆盖命中缓存、延迟、乱序、失败重试和卸载。；用 image-studio-motion、preview、panels 相关 E2E 验证移动端/暗色/减少动画，加载前后卡片尺寸一致，重试 generate 请求数为 0。；不得连接真实收费上游。
