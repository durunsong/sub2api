# 紧凑工作台验证（2026-12-25）

- 基线 `main`：`db403084f1c5759845805cc284a0e7a6906bc247`。macOS、Node 22.23.2、pnpm、Chrome，复用工作区已有依赖。标准库 `liangwei0101/engineering-standards` 返回 Repository not found，未取得可核对的 SHA 或案例。沿用项目规则、已有 Select、BaseDialog、BlobImage、VueUse 和历史 E2E。
- 先验证缺少项目切换器导致组件测试失败、窄屏多选被弹窗阻塞，再完成实现。`pnpm vitest run`：492 个文件、4262 项通过；`pnpm typecheck`、`pnpm run build` 通过；`pnpm run lint:check` 无错误，原有 UpstreamReport.spec.ts 未使用变量警告。构建保留原有包体积和浏览器数据提示。
- `node e2e/image-studio-ecommerce-projects.cjs` 和 `node e2e/image-studio-ecommerce-tab.cjs` 通过。以 `STUDIO_TEST_URL` 指向 Vite，使用现有 Playwright、模拟账号和 API、浏览器 IndexedDB。经 `/image-studio?tab=ecommerce` 验证项目搜索与切换、旧库及草稿保留、身份锁、复制、账号隔离、品类选择、25 场景与 88 款、12 技能、移动预览与连续多选、全屏和键盘；两条流程均未调用生图。
- 补充浏览器实测导入两张示意图，320、375、880、1280、1440px 无页面横向溢出。未做真机、读屏器或生产环境测试。Impeccable 对目录 Tab 选中下划线报边框提示，人工核对为标签导航而非圆角卡片装饰，保留可见选中标志。
- OpenSpec：`openspec validate compact-ecommerce-workspace --strict` 通过。
