# image-studio-ecommerce-entry

## ADDED Requirements

### Requirement: 电商生图工作台-接入用户端电商创作入口
系统 MUST 提供该 Issue 定义的用户可观察能力，并满足范围：在 frontend/src/views/user/MediaStudioView.vue、ImageStudioView.vue 插槽和 features/video-studio/components/StudioTabs.vue 中按用户端显式开启第三项，顺序为图片创作、【电商创作】、视频创作。复用全屏、懒加载、Esc 和现有语言资源。电商内默认智能套图，另设专业工具、场景模板、批量处理、图片工具箱及技能库/我的项目/素材库入口。分模块接入，未就绪态不得伪装成功。下拉统一轻边框、克制青绿选态、比例图示、键盘焦点和窄屏适配。

#### Scenario: 通过真实入口完成主要流程
- **WHEN** 用户执行：登录用户已有普通图片草稿和视频设置；访问 /image-studio?tab=ecommerce，切换工作区、打开下拉、全屏后返回原页并刷新深链。电商页可直达，普通草稿与任务不被清空。
- **THEN** 系统返回该流程预期结果，保留已确认输入、版本及原有工作台状态；只在用户明确触发并确认时进行计费调用。

#### Scenario: 处理关键失败且不扩大副作用
- **WHEN** 遇到：未知 tab 回退到默认图片，保留无参数图片入口和既有视频链接。共享组件默认仍两项；/admin/image-studio 不出现电商或新增配置。
- **THEN** 系统明确呈现该项失败或待确认状态，保留可恢复数据；不得越权、覆盖旧成功结果或自动重放未知付费请求。

#### Scenario: 与现有图片/视频工作台兼容
- **WHEN** 用户从 `/image-studio`、现有图片/视频 Tab、队列或历史继续使用已有流程
- **THEN** 新功能只影响其所属电商 Change，原入口、授权、历史和已确认收费语义保持兼容；管理端不新增电商配置。

#### Scenario: 独立专项验收
- **WHEN** 使用 mock/本地隔离数据执行本 Change 测试
- **THEN** 覆盖：扩展 image-studio-tabs、navigation：深链、切换、刷新、Esc、无权限访问遵循原路由规则。；中英文、明暗主题、窄屏无截断；方向键、确认和退出可用，关闭弹层后焦点归位；切换不触发生成。；不得连接真实收费上游。
