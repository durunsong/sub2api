# 验证记录（2026-12-07）

## 实现范围

- `frontend/src/features/image-studio/useImageStudio.ts`：应用级惰性会话、独立作用域及清理；路由往返保留队列、草稿和结果；同步处理账号切换、退出及跨标签登录变更。
- `frontend/src/features/image-studio/api.ts`、`session.ts`：仅图片请求在传输边界验证实际 JWT 的用户归属，丢弃跨账号旧响应/401；共享 client、后端、计费、视频及工作流业务不改。
- 相应单元测试、`frontend/e2e/image-studio-navigation.cjs`：导航、排队、结果落盘、未保存结果、主动取消、应用隔离、账号参数、登出聚焦、跨标签与 reload。
- 既有图片及视频浏览器 fixture 的合成令牌补充 `user_id`；无真实密钥或请求。
- 更新 `AGENTS.md` 与 `docs/FORK_VS_UPSTREAM.md`。无新依赖或数据库迁移；实现阶段未提交、推送或部署。

## TDD 与独立审查

1. 基线生命周期 45/45 通过；新增导航测试在旧实现上出现 8 个预期失败（请求被 abort、队列不推进、状态/草稿丢失），修改生命周期后全部通过。
2. 独立只读审查提出 3 个 Important：登出后仍刷新目录、新账号继承旧生成参数、跨标签切号后共享令牌可能与旧任务不一致。
3. 针对这些问题补充真实请求拦截器/模拟传输及路由测试，先观察 8 个预期失败；修复后定向 72/72 通过。没有未处理的重要审查问题。
4. 执行取舍：保持原页面接口，不缓存整页；复用现有同步接口，不建立服务端异步任务。刷新仍不保证续跑。浏览器初次测试的两次失败均为折叠批次按钮定位问题，修正选择器后完整通过。

## 最终检查

以下命令均在 `frontend/` 执行，除特别注明；退出码均为 0。

| 命令 | 结果 |
| --- | --- |
| `pnpm exec vitest run src/features/image-studio src/features/video-studio src/stores/__tests__/auth.spec.ts src/api/__tests__/client.spec.ts` | 31 文件、315 测试通过 |
| `pnpm run check:i18n` | 3 测试通过 |
| `pnpm run typecheck` | 通过 |
| `pnpm exec eslint src/features/image-studio/useImageStudio.ts src/features/image-studio/useImageStudio.spec.ts src/features/image-studio/api.ts src/features/image-studio/api.spec.ts src/features/image-studio/api.session.spec.ts src/features/image-studio/session.ts e2e/image-studio-navigation.cjs` | 通过 |
| `pnpm exec vite build --outDir /tmp/sub2api-image-studio-session-build` | 构建通过，产物位于仓库外；未改后端内嵌产物 |
| `node e2e/image-studio-navigation.cjs`（使用宿主 Playwright、测试地址 127.0.0.1:5187） | 菜单、前进/后退、原任务 ID、后台队列/保存、活跃 owner、跨标签切号、reload、不重发均通过；pageerror=0 |
| `node e2e/image-studio-tabs.cjs`（同上） | 活跃标签保护、保存同步、删除同步、关闭标签后中断、无 Web Locks 降级、不自动重发均通过 |
| 所有修改 CJS 的 `node --check` | 通过 |
| 仓库根 `git diff --check`、UTF-8 解码/BOM/U+FFFD 检查 | 通过 |

浏览器使用本地 Vite 与全量 HTTP fixtures；后端代理指定为不可用回环端口，不接生产或付费模型。结束后关闭临时 Vite 并移除工作树测试使用的依赖软链接。

## 限制与非阻断提示

- 本次未运行后端测试或真实付费生成；后端没有修改。
- 未重跑全部前端 3939 个基线测试；最终覆盖直接影响的图片、视频、认证、共享请求客户端及 i18n。
- 构建保留既有大分包和 Browserslist 数据过期提示；视频组件测试仍有既有 fixture 翻译键警告。没有为本任务扩大依赖或翻译修改。
- 用户主动取消、退出/切号、网络或上游错误仍会结束任务。reload、关闭浏览器及浏览器回收不保证续跑。
- 改动保留在本聊天附加的独立工作树；尚未合并到原 `main` 或部署。

## 提交前复审（2026-12-07）

用户已授权审查通过后提交并推送。复核应用作用域、页面调用方、认证存储顺序、队列并发、数据库归属、Web Lock 清理、实际传输令牌检查和已有回归测试，未发现阻断问题。提交前重新运行上述 31 文件/315 项相关测试、typecheck 与定向 ESLint，均通过；差异与 UTF-8/BOM/替换字符检查通过。浏览器与构建使用上节已完成的验证结果，产品代码自该次验证后未再修改。推送目标为独立功能分支 `origin/codex/image-studio-session`，不合并 `main`，不部署。

## main 合并验证（2026-12-07）

用户随后授权合并并推送 main。以已同步的 v0.2.28 提交 `bb31e9aba` 为基线合入功能分支，无冲突；保留上游更新与 Fork 定制。合并后的图片任务代码与已审查功能分支一致。重新执行上述 315 项相关测试、typecheck、定向 ESLint、暂存差异检查及 UTF-8/BOM/替换字符检查，均通过。本次不部署、不执行数据库迁移。
