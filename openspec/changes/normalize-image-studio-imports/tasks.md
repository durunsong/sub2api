# 实施计划

- [x] 转换器 TDD：真实签名、原图保留、HEIC/TIFF 回退、方向、透明、大小限制、资源释放。
- [x] 入口 TDD：参考图与素材归一化、处理中状态、并发上限、账号/草稿切换隔离；扩大文件选择范围与补齐中英文提示。
- [x] 按需依赖及分包；真实浏览器验证 HEIC、TIFF、GIF/BMP/WebP/AVIF、方向和透明，后端格式合同仍成立。
- [x] 更新 Fork 文档；运行相关 Vitest、i18n、类型检查、定向 lint、构建，检查 UTF-8 与 diff。

验收命令：`pnpm vitest run src/features/image-studio src/i18n/__tests__/localeKeyCompleteness.spec.ts`、`pnpm typecheck`、定向 `pnpm exec eslint`、`pnpm build` 和本地 `e2e/image-studio-import.cjs`。

执行方式：本会话直接实施，不提交或推送。OpenSpec CLI 当前未安装，沿用仓库已有目录格式记录，无新增 CLI 依赖。
