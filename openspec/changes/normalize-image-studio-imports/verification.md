# 验证记录（2026-11-30）

## 行为与范围

- 本地导入支持 HEIC/HEIF、JPEG/PNG/WebP/AVIF/GIF/BMP/TIFF/ICO，归一为现有后端接受的 JPEG/PNG；前端导入功能，不改变直接调用公共 API 的协议。
- 核心实现：`frontend/src/features/image-studio/imageImport.ts`、`useImageStudio.ts`；视图导入选择、空 MIME 拖拽、处理中/错误提示；中英文文案、按需依赖及构建分包。
- 新增精确依赖 heic-to 1.6.7、utif2 4.1.0（间接 pako 1.0.11），安装使用 --ignore-scripts；无升级其他依赖，无后端改动或数据库迁移。
- 新增真实图片 fixtures 均为本地生成的纯色图，不含用户照片。

## TDD 与审查

- 首先新增转换器测试，运行时因转换器尚未实现而失败；新增入口测试观察到4项预期失败，再接入实现。
- 独立只读审查发现 TIFF 循环目录可卡住解码、未知压缩可产出全黑图；新增3项回归，先观察失败，再加入目录/字段/压缩校验。真实浏览器也验证14字节循环TIFF和未知压缩均被拒绝。

## 检查入口

- `pnpm vitest run src/features/image-studio src/i18n/__tests__/localeKeyCompleteness.spec.ts`
- `pnpm typecheck`
- `pnpm exec eslint` 对本次改动的 TS/Vue/CJS 文件进行定向检查。
- `pnpm build`
- 使用主机提供的 Playwright 运行 `node e2e/image-studio-import.cjs`（本地 Vite）：12个真实样本、方向、透明、文件签名、数据URL与IndexedDB、5000像素自动缩小、损坏/异常TIFF；CSP 与项目现有 worker-src blob: 对齐，不开启 unsafe-eval。
- `STUDIO_TEST_URL=http://127.0.0.1:5180 node e2e/image-studio-ui.cjs`（本地生产构建预览）：新增真实 HEIC 上传并确认零生成请求；回归粘贴/拖拽/数量限制、素材、遮罩、草稿恢复、管理设置及手机宽度布局。
- `git diff --check`；所有改动文本 UTF-8、无BOM、无U+FFFD检查。

## 最终结果

- Vitest：20个测试文件、137项全部通过。
- 类型检查、定向 ESLint、生产构建：退出码0。
- 真实Chrome导入测试及生产构建UI回归：退出码0，页面错误为空，手机宽度无横向溢出。
- 最终文本检查：22个文本文件UTF-8通过，无BOM/U+FFFD；`git diff --check`通过。

## 限制

未连接真实收费模型、未部署、未提交或推送；未在 iPhone/Android 真机测试。AVIF 等依赖浏览器自身解码能力，HEIC/TIFF 有专用本地回退，个别不支持的编码会明确报错。RAW/PSD/SVG 不支持直接导入，不能宣称任意图片格式和任意体积均支持。

构建仍有现有动态导入/包体积及 Browserslist 数据较旧提示；HEIC 解码包约3.22MB（gzip约790KB），仅遇到HEIC原生解码失败时加载，TIFF约109KB（gzip约40KB）。
