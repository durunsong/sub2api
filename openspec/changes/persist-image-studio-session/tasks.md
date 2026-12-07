# Image Studio Session Implementation Plan

**Goal:** 已授权的图片生成任务在同一应用内跨菜单持续执行。
**Architecture:** 保留 `useImageStudio()` 的返回接口，以 Vue App 为键惰性创建 detached effect scope。
**Tech Stack:** Vue 3.5、Vue Router、Vitest、原生 IndexedDB/Web Locks。
**Spec:** `specs/image-studio-session/spec.md` 与 `design.md`。

执行方式：本会话直接实施；用户已在方案确认后要求开始。无提交、推送或部署。OpenSpec CLI 未安装，沿用现有仓库格式，不安装依赖。

## Global Constraints

并发 3、最多 30 个活动任务；用户内容仅在浏览器；无自动重放收费请求；不修改后端、视频、AI 文本工作流、数据库格式和依赖。

## Review Focus

初始化尚未完成就离开；离开期间队列继续；存储失败时未保存 Blob 保留；离开期间退出/切换账号；应用销毁清理及多个应用隔离。

## Task 1: 应用会话与导航回归

Files: `frontend/src/features/image-studio/useImageStudio.ts`、`useImageStudio.spec.ts`。
Interface: `useImageStudio()` 返回原有 refs 和函数，不修改消费者。

- [x] 添加真实内存路由导航测试，验证原信号未取消、同一会话/任务复用、离开时队列推进和结果保存、未保存结果保留、取消与账号/应用清理。
- [x] 运行 `pnpm exec vitest run src/features/image-studio/useImageStudio.spec.ts`，确认新增导航测试因现有卸载清理失败。
- [x] 用应用级 WeakMap 与 detached effectScope 包装原会话；初始化和清理改为作用域级，账号监听同步执行。
- [x] 重跑任务生命周期、图片模块与页面测试，确认通过。

## Task 2: 浏览器验证与交付

Files: `frontend/e2e/image-studio-navigation.cjs`、`AGENTS.md`、`docs/FORK_VS_UPSTREAM.md`、本变更验证记录。

审查修复范围：`api.ts`、`session.ts` 及 `api.session.spec.ts`，核验真实请求令牌的用户归属；旧浏览器脚本仅更新合成登录 fixture，视频业务代码不改。新增登录/草稿/退出及跨标签测试先出现 8 个预期失败，修复后 72 个定向测试通过。

- [x] 浏览器 HTTP fixtures 验证实际菜单离开/返回、后台保存、不重放、跨标签 owner、reload。
- [x] 更新 Fork 维护说明，记录实施范围与限制。
- [x] 运行相关测试、typecheck、定向 eslint、构建、`git diff --check` 和 UTF-8/BOM/替换字符检查。
- [x] 独立审查最终差异并修复重要问题；记录命令、结果和未覆盖项。详见 `verification.md`。
