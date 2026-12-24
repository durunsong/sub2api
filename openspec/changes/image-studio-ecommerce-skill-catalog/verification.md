# 验证记录

- Issue：[#14 内置技能目录与场景模板](https://github.com/durunsong/sub2api/issues/14)，总览：[#10 电商生图工作台](https://github.com/durunsong/sub2api/issues/10)。目标分支 `main`，实现基线 `c3b1efb3a4d81a8b33159ff0d37066134ff62fdc`。前置 Issue #11、#12 的实现由本分支纳入；PR 需按 #11 → #12 → #14 的依赖顺序合并。全批跨 Change E2E 仍归 #27。
- 工程标准库：仓库 AGENTS.md 未绑定 `engineering-standards` 仓库或案例。GitHub API 对 `liangwei0101/engineering-standards` 返回 404，无法取得完整提交 SHA、`CASE.md`、正反例或该提交的验证入口；未伪造案例。替代依据为本仓库 `AGENTS.md`、`docs/FORK_VS_UPSTREAM.md` §8.8、既有工作台约定和本 Change 验收标准。
- 功能参考：`liangdabiao/ecom-details-image` `fb502cca8d7bf06b8dd110be505986a24d4ebf0d`；`xianyu110/ecommerce-image-skills` `f4566fdc812584425728862ad8e08c90883d81ee`。只使用项目名、稳定技能 ID 和独立撰写的目录说明/提示词，没有搬入源仓库脚本、图片或大段原文。两份参考仓库的完整源文件未在本项目作为依赖安装。
- 环境：macOS arm64，Node `v22.23.2`，pnpm `10.33.2`，Vitest `2.1.9`，Vite `5.4.21`，Chrome channel Chromium；本地 Vite fixture API，无真实付费请求。
- TDD：针对状态持久化边界先增加回归断言，初次运行失败于缺少 `selectedVariantIDs`；补齐实现后通过。真实入口测试先发现原 tab 测试会把目录内 tab 算入工作台导航；修正为定位真实工作台 tab 后通过。
- `pnpm vitest run src/features/image-studio/ecommerce/catalog/registry.spec.ts src/i18n/__tests__/localeKeyCompleteness.spec.ts`：2 个文件、8 项通过。
- `pnpm test:run`：491 个文件、4255 项通过。
- `pnpm typecheck`：通过。
- `pnpm run lint:check`：0 error；1 条既有 warning，`src/components/admin/upstreams/__tests__/UpstreamReport.spec.ts:60` 未使用变量。
- `pnpm run build`：通过；存在既有 Browserslist 过期、mixed dynamic/static import 和超大 chunk 提示。
- 真实入口 E2E：`STUDIO_TEST_URL=http://127.0.0.1:3000 NODE_PATH=/Users/lance/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules node e2e/image-studio-ecommerce-tab.cjs`：通过。检查用户路由/工作台 tab、25 场景、88 变体、品类推荐与主动选择分离、技能目录 12 项、重新加载后选择仍在、键盘导航、全屏、窄屏和 0 次生图请求。
- 未覆盖：远程更新包验签/回滚、其余技能处理器和完整商品到交付链路属于后续 Change；本次没有管理员登录会话 E2E。离线固定目录在真实工作台已覆盖；付费生成链路明确不由目录浏览触发。
