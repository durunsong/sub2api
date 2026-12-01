## Context

参考站的文章同时提供跨文章目录与页内章节定位。sub2api 已使用 Vue、marked 和 DOMPurify。控制台的用户自定义菜单可通过 md: 页面或外部页面提供旧教程。

## Decisions

- 采用单级分类和文章排序。文章地址使用固定 ID，编辑标题、移动分类或重新发布后书签仍然有效。
- 在 PostgreSQL 同一行保留稿件与发布快照。保存稿件只更新编辑字段。发布一次性复制标题、分类、排序与正文，下架一次性清空快照。
- 写操作附带 revision，数据库条件更新在发生编辑冲突时保留先保存的一方。公开列表在数据库查询阶段仅投影已发布摘要。阅读接口沿用登录态。
- 管理员通过 Markdown 编写表格、列表、图片链接和代码示例。编辑预览与读者页面使用相同的白名单渲染器。
- 保留自定义菜单地址与公开站点文档 URL。初始文库为空，管理员自行决定哪篇文章先上线。

## Rollout

发布包含新增迁移和前端资源的同一版本。在测试环境验证一篇草稿从创建到发布、再次修订与下架的全过程。应用回退时保留新增表，后续升级仍可读取已编写的稿件。

## Reader layout refinement

The reader keeps a compact search field in the article navigation and opens a wider results panel over the content. Focus and match highlighting follow the existing primary theme. The article occupies the available page width with reduced horizontal padding; the shell retains its title and the duplicate large title is omitted.

## Screenshot instructions

Use ordinary Markdown tables with headers 步骤 / 说明 or Steps / Description and two columns, with at least one image in the first column. Add the controlled layout class only after sanitization. The toolbar accepts one HTTPS URL (or same-origin HTTP URL) per line and Markdown instructions, escaping table delimiters. Shared guide-only CSS renders 72% / 28% columns and stacks each row below a 36rem content width. Screenshot articles keep the outline above the content. Unlinked reader images open an accessible enlarged preview, close with Escape, and restore focus. No uploads, video embeds, dependencies or API changes.
