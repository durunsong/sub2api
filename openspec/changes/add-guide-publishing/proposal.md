## Why

使用教程原本来自自定义菜单、站点文档 URL 或密钥页的固定链接。管理员需要在控制台编写并发布教程，用户需要稳定的文章与章节地址。

## What Changes

- 增加按分类、排序值组织的 Markdown 文章。管理员可保存草稿、预览、发布、下架和删除。
- 已登录用户从侧栏、页头和密钥配置提示访问站内阅读器。文章目录支持标题搜索和章节定位。
- 保留自定义页面的原地址以及首篇发布前的旧文档入口。

## Capabilities

### New Capabilities
- `guide-publishing`: 站内教程编写、发布与阅读。

## Impact

涉及控制台导航、Vue 页面、Go API 和一张独立的 PostgreSQL 表。沿用现有认证、数据库连接、Markdown 与 HTML 清理依赖。
