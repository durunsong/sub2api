## Decisions
按站点时间固定 2026 年，区间左闭右开。只接受当前登录主体。菜单、NEW、邀请和横幅不设活动日期。状态查询不消费邀请，领取或查看立即记录状态，条件更新决定唯一领取者，跨年不重置。稍后和关闭不能覆盖已读。年内按截止时间更新预览；年后首次领取或查看时以留存用量生成不可覆盖的正式快照。若明细已全部清理，仅回看标明截止时间的已有预览。仅存按日折叠后的月数据、活跃天数、连续天数、请求模型前三、模型数和四种 Token 总量；不存请求、密钥、内容或费用。

用量表排除策略拒绝；按请求模型统计，缓存不重复加 TTL。统计下界取年初和清理水位的较晚者，明确展示留存范围。首次生成前已清理的记录不能恢复，全部清理且无快照时无入口；不扫描全站或回填。用户删除级联清理。发布先应用新增表再升级服务；回退应用保留表，不还原历史迁移。

## API and interaction

- `GET /api/v1/usage/annual-report/status` 只返回 `available/new/invite/banner`，已有快照时无需读用量表，否则只查存在性。
- `POST /api/v1/usage/annual-report/:action` 限 `claim/open/later/dismiss` 及只读 `status`。只有领取获胜方和查看操作返回个人汇总。邀请先由服务端领取；断网或离页可能消耗当年唯一邀请，菜单仍可访问，不自动重复打扰。
- `open` 总是标记已读；有正式快照直接回看，否则实时聚合。`claim` 不算查看。Esc、遮罩和关闭按钮仅关闭已领取邀请；`later` 设置仪表盘提醒，`dismiss` 关闭横幅。已读优先。按用户切换清空状态并丢弃迟到响应。
- 日历日基于站点时区；同一天多模型只累计一天，跨月连续。按请求数降序、同数按模型名升序。`tokens` 顺序为输入、输出、缓存读取、缓存创建。Token 为零不影响活跃。最高月份的日均只按该月活跃日计算。

- 首屏与邀请使用实时站点品牌。响应 `member_days` 是从注册日（含）到报告截止自然日（含）的相伴天数，按站点时区算，跨年注册不截断；正式报告的 `until` 为下一年年初，不计入。读出快照后计算，兼容旧快照，不改变 `days`（活跃天数）、月度、连续活跃、日均 Token 或邀请资格。

## Verification

- `backend`: `go test ./internal/handler ./internal/service -run AnnualReport`，`go test -tags=integration ./internal/repository -run '^TestAnnualReportPostgres$' -count=1 -v`（一次性 PostgreSQL/Redis 容器，含迁移、站点年界、拒绝过滤、并发领取、不可覆盖快照和已读保护）。
- `frontend`: `pnpm vitest run src/components/annual src/stores/__tests__/annualReport.spec.ts src/stores/__tests__/announcements.fetch.spec.ts src/components/layout/__tests__/AppSidebar.channels.spec.ts`。额外核验 320px、390px 与桌面宽度下头部、四段滚动、横幅回看和零 Token 展示。
