# Group Batch Sort Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** 实现用户选定的双栏批量排序，审查通过后提交并 push。

**Architecture:** `GroupSortModal.vue` 独立拥有加载、草稿、选择、拖放和保存生命周期；`GroupsView.vue` 只控制打开与保存后刷新。`groupSort.ts` 提供保持相对顺序的纯排序函数。

**Tech Stack:** Vue 3、TypeScript、现有 Tailwind/BaseDialog/Icon、Vitest/Vue Test Utils。

**Spec:** `docs/superpowers/specs/2026-12-05-group-batch-sort-design.md`

## Global Constraints

- 复用活动分组读取范围和现有排序更新接口；不改后端、不安装依赖。
- 取消不写入，失败保留草稿，保存过程中锁定操作。
- 中英文、深色和窄屏；拖放具备按钮替代方式。
- 仅提交本任务内容；用户已授权审查通过后 push。

## Review Focus

- 非连续选择跨越目标行时移除再插入的位置计算。
- 搜索隐藏已选项时整批移动的完整性。
- 拖动期间自动滚动后落点重新计算、指针离开和取消时的清理。
- 关闭再打开、加载失败及保存中重复事件的竞态。
- 初始相同 sort_order、空列表、选择全部和无变化时的保存边界。

### Task 1: 排序组件及父页面接线

**Files:** 新增 `frontend/src/components/admin/group/{GroupSortModal.vue,groupSort.ts}` 及相应 `__tests__`；修改 `frontend/src/views/admin/GroupsView.vue`、中英文 `i18n/locales/*/admin/overview.ts`，扩展页面集成测试。

**Interfaces:** `moveSelectedGroups<T extends { id: number }>(groups: T[], selectedIds: ReadonlySet<number>, target: 'start' | 'end' | { id: number; side: 'before' | 'after' }): T[]`；组件 props `show: boolean`，事件 `close`、`saved`。

- [x] 写失败测试：`[1,2,3,4,5]` 选择 `[2,4]`，移末尾得到 `[1,3,5,2,4]`，移到 3 后得到 `[1,3,2,4,5]`；覆盖首位、已选目标、空选择及不修改输入。
- [x] 运行算法测试观察缺失实现失败，实现最小纯函数后通过。
- [x] 写组件行为测试并观察失败：多选跨搜索、首尾/目标移动、撤销、保存载荷、失败保留、取消、重复保存、过期加载及指针拖放/滚动。
- [x] 实现组件、双语文案与父页面接线；增加父页面保存刷新回归。
- [x] 运行聚焦测试、类型检查与目标文件 lint，修正失败。

### Task 2: 验证、审查与交付

**Files:** `AGENTS.md`、`docs/FORK_VS_UPSTREAM.md` 及本计划的执行记录。

- [x] 更新 Fork 定制说明，记录实测结果。
- [x] 运行 `pnpm exec vitest run`、`pnpm typecheck`、目标 `pnpm exec eslint ...`、`pnpm build`；检查 UTF-8、BOM、乱码、`git diff --check`。
- [x] 检查真实组件的本地浏览器拖放与布局。
- [x] 请求独立只读代码审查；修复重要问题并运行相应回归。
- 交付动作（验收通过后执行）：提交，在原检出无变化且远端未前进时快进 `main`，正常 push（不 force）；核验远端提交。

## 执行记录

- 起点：`16d89c3f4`，原 `main` 工作区干净，远端 `main` 同步。在隔离工作树执行，复用本机已有前端依赖。
- 设计和执行由用户选型及“开发、审查后直接 push”授权，无需重复方案确认。

- TDD：纯函数占位实现出现 6 个预期失败；组件占位实现出现 12 个预期失败；父页面接入前新增集成用例失败。完成实现后通过。
- 独立审查发现并修复插入线所在行间隙无法落位、取消拖动仍显示移动提示的问题。新增回归先出现 4 个预期失败，修复后通过；再覆盖可见插入线外半边且邻居已选中的情况。独立复审无阻塞项。
- 原平台配色静态断言随排序 UI 提取到组件同步调整；保留 Kiro 共用配色函数约束。
- 浏览器使用真实组件与模拟 API，60 项样本验证多选拖至末尾（第 59–60 位）、定位、撤销和保存；390px 宽度验证上下布局与按钮操作。独立复审还验证插入线两侧、边缘自动滚动、键盘放置与模拟触摸；未连接生产 API 或物理 iOS 设备。
- `pnpm build` 最终版本通过（含 i18n 检查及 vue-tsc）；目标 9 个代码文件 ESLint 通过；Impeccable changed detector 输出空数组。构建保留既有 Browserslist 数据较旧与大分包提示，未新增依赖或扩大优化范围。
- 最终全量 `pnpm exec vitest run --maxWorkers=4 --minWorkers=1`：462 个文件、3927 项测试通过；最终 `pnpm typecheck` 退出 0。`git diff --check` 和全部任务文本的 UTF-8/BOM/替换字符检查通过。
