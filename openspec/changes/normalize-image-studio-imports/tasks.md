# 实施计划

- [x] 转换器 TDD：真实签名、原图保留、HEIC/TIFF 回退、方向、透明、大小限制、资源释放。
- [x] 入口 TDD：参考图与素材归一化、处理中状态、并发上限、账号/草稿切换隔离；扩大文件选择范围与补齐中英文提示。
- [x] 按需依赖及分包；真实浏览器验证 HEIC、TIFF、GIF/BMP/WebP/AVIF、方向和透明，后端格式合同仍成立。
- [x] 更新 Fork 文档；运行相关 Vitest、i18n、类型检查、定向 lint、构建，检查 UTF-8 与 diff。

验收命令：`pnpm vitest run src/features/image-studio src/i18n/__tests__/localeKeyCompleteness.spec.ts`、`pnpm typecheck`、定向 `pnpm exec eslint`、`pnpm build` 和本地 `e2e/image-studio-import.cjs`。

原始变更（2026-11-30）执行方式：本会话直接实施，不提交或推送。OpenSpec CLI 当前未安装，沿用仓库已有目录格式记录，无新增 CLI 依赖。

## 2026-12-28 手机图片兼容修复

- [x] PNG 输出、有限头部预检、HEIC 回退复用、剪贴板单图去重。
- [x] 图片与电商参考图/素材逐项导入并在混批时保留错误报告。
- [x] 视频参考图与资产接入，阻止转换中提交、账号或会话切换后的过期写入，专业模式显示转换原因。
- [x] 触屏删除和缩略图回归；浏览器用真实格式检查签名、尺寸、弹窗反馈及无额外生成请求。
