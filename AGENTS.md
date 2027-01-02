# sub2api Fork — AI 协作规则

本仓库是 **[Wei-Shaw/sub2api](https://github.com/Wei-Shaw/sub2api)** 的 Fork（`origin`: durunsong/sub2api）。
修改任何代码前，**必须先阅读** [`docs/FORK_VS_UPSTREAM.md`](docs/FORK_VS_UPSTREAM.md) 了解相对官方的全部差异。

同时遵守仓库根目录 `D:\Dowsure\AGENTS.md` 的安全边界；本文件为 **sub2api 子项目就近规则**，冲突时以本文件 Fork 定制说明为准（不得突破金融/安全红线）。

Cursor 场景下还会加载 [`.cursor/rules/sub2api-fork.mdc`](.cursor/rules/sub2api-fork.mdc) 作为强制提醒。

---

## 1. 项目身份

| 项           | 值                                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------------ |
| 上游官方     | https://github.com/Wei-Shaw/sub2api                                                                                |
| 已同步基线   | tag **v0.2.35**                                                                             |
| 当前 VERSION | `backend/cmd/server/VERSION` = **0.2.35**                                                                          |
| 完整差异文档 | **`docs/FORK_VS_UPSTREAM.md`**（相对历史基线；含 Fork 扩展见文档 §8.2 / §12；快捷清单见 `FORK_CUSTOMIZATIONS.md`） |
| 快捷索引     | `FORK_CUSTOMIZATIONS.md`                                                                                           |

**本 Fork 不是官方纯净版**。不得为了「与上游一致」删除 Kiro、XorPay、Access Ban 或 UI/支付定制。

---

## 2. Fork 独有模块（改代码前必确认）

- **Claude 账号连接测试**：保留上游模型别名；映射前后任一模型不支持温度时，测试请求不得自动补 `temperature`。

### Kiro 平台（最大模块）

- 后端：`backend/internal/pkg/kiro/`、`kirocooldown/`、`anthropictokenizer/`、`service/kiro_*.go`
- 前端：`api/admin/kiro.ts`、`useKiroOAuth.ts`、紫色平台图标与账号 UI
- 用户端品牌别名：仪表盘、API Key、可用渠道、订阅、购买与错误请求统一把内部 `kiro` 显示为 **Claude**，并支持用 `claude` 搜索；管理端仍显示真实 Kiro
- 迁移：`135`、`145`、`151`–`153`（kiro 相关）
- **计费口径**：`kiro_credits`；cache_read **不重复计入** input_tokens
- **429**：独立冷却，跳过通用 `HandleUpstreamError`
- **上游请求 ID**：直连 Messages、Responses/Chat 桥接返回真实上游响应头快照；客户端生成的 Claude 请求 ID 不得用于上游 ID 落库。精简账号列表保留六个 Kiro 配额/运行状态字段。

### XorPay 支付

- `backend/internal/payment/provider/xorpay.go`、`TypeXorPay`
- Webhook：`/api/v1/payment/webhook/xorpay`
- 原支付类型 `xorpay` 继续表示支付宝，展示名 **XorPay（支付宝）**；同一实例可显式启用 `wxpay`，发送 XorPay `pay_type=native`，用户端复用微信二维码提示。
- 管理端沿用实例支付类型开关与微信通道冲突检查；服务端兼容 `xorpay_wxpay` 来源，不触发官方微信 OAuth。回调仍走 XorPay 路由，按订单实例验签与幂等到账。配置见 `docs/XORPAY_WECHAT_SETUP.md`。
- XorPay 微信订单固定实例；全局 registry 只注册其历史 `xorpay` 别名，禁止接管无实例快照的旧官方微信订单回退。

### 全局访问封禁 Access Ban（官方 v0.1.164 无）

- 已提交：IP/CIDR 封禁 — 迁移 `159`、`IPBanService`、`ip_ban_guard` 中间件、`IpBansView`
- **Fork 扩展**：`accessban` 包 — 规则类型 `ip` / `ua` / `ip_ua` / `email_suffix`；迁移 `160`；注册邮箱格式校验 `registration_email_format.go`
- 管理端批量删用户：`POST /api/v1/admin/users/batch-delete`
- 登录防护：邮箱前缀含 `admin`（忽略大小写）时，一次凭据错误即自动封禁可信公网 IP 24 小时（`admin_login_failure`），不覆盖人工或停用规则。同账号与 IP 在 15 分钟内连续 5 次凭据错误时另限该组合密码登录 15 分钟；成功只清零组合计数。
- `ip_bans_menu_enabled` 默认显示封禁管理菜单，关闭仅隐藏菜单并拦截页面直达，不影响管理员接口权限或规则执行。
- 注册风控（迁移 `266_signup_protection.sql`）：登录、注册人机验证独立，注册策略默认观察。弱信号不可单独拒绝；临时限制仅严格模式生效。新建账号事务内复核，拒绝统一为「暂时无法注册，请联系管理员。」。部署前核对 `server.trusted_proxies`，配置、豁免与回退见 `docs/FORK_VS_UPSTREAM.md` §8.3。
- `/admin/ip-bans` 的 `effective` 仅为筛选条件（启用且永久或尚未到期）。同 IP 注册限制默认关闭，使用认证路由的可信地址及建号事务锁，邮箱与第三方新用户共用滚动窗口；不拦已有用户登录、管理员建号，不下发限额原因或参数。保留迁移 `265_registration_ip_events.sql` 和管理员专用设置，详见 `docs/FORK_VS_UPSTREAM.md` §8.3。

### 其他 Fork 定制

- **分组批量排序**：`/admin/groups` 使用双栏多选与整批拖放，支持跨搜索保留选择、目标定位、首尾/行前后放置、边缘自动滚动和撤销。继续只排序现有活动分组，保存复用原排序接口与每项递增 10 的序号；取消不写入、失败保留草稿、保存中锁定操作。

- Nano Banana、Seedream、Midjourney 的九个 Images 模型走自定义 OpenAI API-key 账号。合并时保留精确模型名、工作台能力和 Midjourney 显式按次结算。工作台区分请求尺寸和首张图片的实际尺寸；兼容有效的带填充 Base64 图片，错误仅展示固定类别或 HTTP 状态码，不透传上游地址或正文；本地失败记录保存结束时间，旧记录无结束时间时不推算耗时。

- **Muse 媒体兼容**：通过显式模型映射的 OpenAI API-key 自定义网关接入 Muse2API，支持图片生成/参考图编辑及视频创建/状态/内容与双工作台。Muse 不得进入 GPT Responses 图片工具转换；图片必须配置三档按张价格，视频必须配置显式每秒价格。保留任务归属、成功后一次结算、不自动重发付费创建、审核及 `NoContentPersistence`；上游 Muse2API 自身存储不属于本地隐私承诺。配置见 `docs/MUSE_MEDIA_SETUP.md`。
  Muse 视频可使用原任务返回的同源媒体地址或独立公网 IP 媒体地址（独立域名不开放），必须保留出站策略、公网校验、路径限制和禁止跳转，媒体下载不带账号凭据。视频内容流式传入浏览器 IndexedDB，不在应用服务器落盘或完整缓冲；中断/超限必须终止响应，不能保存为成功视频。反向代理禁用内容缓存/缓冲，流式中转仍消耗带宽。 CSP 默认策略与旧自定义策略增强必须允许 `media-src blob:`，用于本地视频元数据读取和播放；不得向脚本或默认来源放开 Blob。

- **用户电商工作台**：`/image-studio?tab=ecommerce` 根据工作区宽度排列项目、目录和预览。项目切换器内管理搜索与备份；手机点样式名查看详情，点选择可连续多选。保留按用户隔离的本地数据，不在目录发起生成。见 `openspec/changes/compact-ecommerce-workspace/`。
- **工作台图片预览与保存**：`BlobImage` 只在外框应用一次位移和缩放。触屏单图支持系统保存、浏览器下载回退和长按原图，取消不二次下载；多图本地 ZIP。
- **AI图片/视频工作台**：`/image-studio` 与 `/admin/image-studio` 保持原路由并用 Tab 切换；图片预览关闭按钮位于弹窗标题栏右上角并使用大尺寸点击区域，直接访问 `/image-studio` 会规范化为 `/image-studio?tab=image`。视频移植 basketikun/infinite-canvas 新版统一创作页，代码在独立 `features/video-studio`，数据按用户保存在独立 IndexedDB；管理员使用独立 `video_studio_config`。只接通已有 Grok/聚合视频网关，分组媒体开关、审核（含尾帧）、任务归属及结算不可绕过；刷新只查原任务，不自动重发付费生成。单条记录可经确认从当前用户的本地历史删除，保留素材库副本与草稿，不取消远端任务或退费。不得为视频更新改动图片生成/存储/遮罩/工作流逻辑。视频目录和生成校验须共用模型与模式的能力限制；自动比例、分辨率和成功结算的请求档位须保持一致。上游基线与维护映射见 `docs/VIDEO_STUDIO_UPSTREAM.md`。

- **视频专业创作**：`/image-studio?tab=video` 默认快速创作，专业模式在 `frontend/src/features/video-studio/production/`。项目按用户独立存入 IndexedDB，禁止在服务端保存剧本或媒体。`/image-studio/videos/{plan,frame,speech}` 必须保持私有转发、授权复核、审计正文/查询排除和付费不自动重发。专业视频创建必须传 `production: true`，前后端都拒绝无图；全批预检后才确认，暂停只停止查询和后续派发。快速创作仍可纯文本生成。项目用量仅按本人分组与真实调用标识匹配。剪映草稿为实验功能，未经桌面端实测不得宣称兼容。详见 [验收记录](openspec/changes/add-video-production/verification.md)。
- **视频错误透传**：Muse 的 `error/message/msg/detail/last_error` 经网址和凭据过滤后返回请求方，以纯文本保存在浏览器 IndexedDB。直接 API 与工作台均遵守 `NoContentPersistence`，不得把创作错误正文写入 Ops。状态 GET 最多连续重试三次；已完成任务的内容 GET 对网络/超时/临时 HTTP 错误最多重试两次，取消立即停止。查询、下载、解析失败及解析超时分别提示，保留原任务与安全上游原因；不自动重发创建或确认。Muse2API 当前视频协议无会话接续确认接口，不得伪造二次确认能力。
  部署中的 Muse 使用 `in_progress` 表示生成中，适配器必须归一为 `processing` 并继续查询；不能按未知状态返回 502 或提前结束任务。

- **手机图片导入**：图片创作、电商项目、视频快速/专业创作统一按真实签名在浏览器解码。支持 HEIC/HEIF、JPEG/PNG/WebP/AVIF/GIF/BMP/TIFF/ICO；合规 JPEG/PNG 保留原字节，超限时缩小，其他格式转 PNG；输出≤10MiB，保留透明与方向，原图≤32MiB、解码≤64Mi像素，输出长边≤4096。HEIC/TIFF 解码器按需独立分包，沿用已有 CSP；转换中禁用生成，账号/草稿切换丢弃旧结果。混批保留成功项并汇总失败，视频参考图另守模式上限及 30MiB 总量。RAW/PSD/SVG 明确提示先导出；不改后端协议、遮罩、计费和隐私边界。

- **工作台全屏同步**：图片和视频 Tab 共用页面级全屏状态，点击 Tab 或切换 `tab` 查询参数均保持当前状态；任一 Tab 退出全屏后另一 Tab 同步退出，保留草稿及弹窗优先处理 Esc。
- **生图参数排版**：简短参数优先两列（分辨率/宽高比、尺寸/质量），单项填满、窄容器单列；不得为排版改变模型能力或请求参数。
- **生图批次交互**：同次提交按 IndexedDB 中显式批次分组，旧记录不猜组，删除图片不补位；扇形展开及单/多图本地下载保留每张原请求与计费。已有任务的新增生成统一确认，完成通知五秒消失。管理端全选/全不选仅作用当前筛选的有效组模型，不覆盖筛选外和失效组旧配置。
- **生图记录批量删除**：成功历史和失败/取消/中断任务共用多选、全选及删除确认；全选只作用当前筛选结果（包含折叠批次），筛选隐藏项清除选择，排队/运行及未保存成功结果不参与删除。下载/分类仅处理成功历史，任务批量删除只刷新/广播一次，复用当前用户本地存储并在账号切换时停止。
- **生图跨菜单续跑**：图片会话按 Vue 应用惰性创建，任务、队列、草稿、未保存结果及 Web Lock 不随路由卸载；切换菜单、站内前进/后退后复用原任务，不重发收费请求。同标签及跨标签切号/退出中止旧任务并重置生成参数，退出后不刷新授权目录；图片 adapter 在请求拦截器之后核对实际 JWT 的 user_id，旧响应/401 不清除新账号登录。应用销毁统一清理；reload 仍提示中断，不自动恢复收费生成。视频与 AI 文本工作流生命周期不变。验证见 `openspec/changes/persist-image-studio-session/`。
- **局部编辑与提示**：原生遮罩模型必须发送原图和独立PNG遮罩，透明选区、其余不透明；不得把蓝色涂层合入唯一原图。非遮罩模型明确标记引导模式，发送原图与标记图。遮罩随本地任务/历史保留供明确重试，普通生成不自动继承；擦除清空边缘不算有效选区。工作台纯图标使用可悬停/聚焦/逃逸关闭的本地化气泡，关闭提示仅通过BaseDialog显式opt-in。

- **生图审查边界**：收藏/分类必须原子更新已有 IndexedDB 记录；备份导入必须协调旧草稿自动保存。已保存的失效分组展示覆盖允许原样保留或删除，但不得新增/修改。AI 创建工作流与 AI 系列提示词通过授权文本模型及既有网关计费，必须先审核再保存本地或生图；未知视觉能力不发送参考图。所有可达文本网关错误日志也必须遵守 `NoContentPersistence`，不得把上游回显正文写入日志或账号错误字段。
- **在线 AI 生图工作台**：用户 `/image-studio`、管理员 `/admin/image-studio`；图标配右侧文字“全屏工作台／退出全屏”切换工作区全屏（隐藏 header/侧栏，保留草稿，Esc 优先关闭弹窗）；预览桌面左图及缩放、右信息及操作，窄屏上下排列。短视口自动显示底部生成操作条，等待卡片提供取景框显影动效（低动态替代、离屏/后台暂停）；配置流程见 `docs/IMAGE_STUDIO_SETUP.md`。上传/生成/历史参考/素材图片统一本地预览，支持切图、原始尺寸、缩放拖动、触摸及键盘；素材预览与用作参考图分离。参考图支持 Ctrl/Cmd+V 直接粘贴和拖拽高亮，保留文字/弹窗粘贴行为及并发数量校验；按授权分组自动发现 GPT/Grok/Gemini 与已映射图片别名，配置只覆盖工作台展示。JWT 请求经进程内同步网关复用分组计费与配额；`internal:images:` 凭据只作内部账务身份，禁止外部认证、常规密钥管理与 DTO 回显。图片、参考图、历史、素材、分类、模板和草稿仅按用户隔离保存在 IndexedDB；`NoContentPersistence` 路径保留安全判定及账务元数据，但不得把创作内容写入审核、Ops、账号错误或日志。无新增迁移。详见 `docs/FORK_VS_UPSTREAM.md` §8.8。
- **Grok + Kiro 配额**：迁移 `157` CHECK 必须含 `kiro` 与 `grok`
- **Ops**：`DELETE /ops/errors` 批量删错误日志
- **VersionBadge**：隐藏「立即更新」，保留版本提示与 changelog 链接
- **支付 UX**：用户端分组倍率只显示独立配置的正数 `display_multiplier`（迁移 260），默认 0 隐藏，不参与计费。二维码 payAmount / creditedAmount 分离
- **充值页 A1**：`/purchase` 的充值和订阅共用 `max-w-7xl space-y-6` 容器，切换时通栏双按钮和内容区保持对齐。充值采用快捷金额与自定义金额同网格、右侧结算及窄屏单列。充值帮助默认展开，允许手动收起。保持初始不预选金额、活动与渠道限制、支付币种实付和 USD 到账分离；`PaymentMethodSelector` 仅充值启用紧凑模式。见 `docs/FORK_VS_UPSTREAM.md` §4.3。
- **支付商品标题**：订阅优先使用套餐 `product_name`，为空或仅空白时回退套餐名称，再应用全局商品名前后缀；不得额外硬编码 `Sub2API Subscription`。余额充值标题保持既有金额/币种规则，各支付渠道共用服务端标题生成逻辑。
- **余额消费不透支**：普通余额消费最多扣可用余额，已放行请求超额由平台承担；单笔/批量/兼容扣费通过 `usage_balance_settlements` 原子记录实扣与承担金额。迁移 `254_usage_balance_settlements.sql` 不清理历史负余额；真实用量和配额保持完整，缓存与余额提醒使用实扣金额。
- **购买页智谱筛选**：OpenAI 协议下名称、分组名或描述含 `GLM` 的套餐显示为 `智谱-GLM Plan MAX`，普通 OpenAI 分类必须排除这些套餐
- **购买页套餐标签**：普通 OpenAI 与 Gemini 的筛选 tab、套餐卡片及购买确认徽章统一显示 `OpenAI(GPT Pro 50x)`、`Gemini Ultra`；保留 GLM 特例和内部平台值，仅调整展示文案。
- **套餐卡片布局**：平台与有效期在独立可换行的元信息行，套餐标题另起整行、完整换行，不再两行截断；保留平台配色与原购买行为，窄屏价格允许换行。购买列表采用方案 B 紧凑瀑布流：保留原响应式列数和 16px 间距，按套餐 DOM 顺序填入最短列，卡片自然高度；容器/卡片尺寸及筛选变化后重新定位，无 ResizeObserver 时回退普通网格。购买摘要卡片使用 18px 内边距、18px 标题和 32px 价格；价格、总额度和重复购买规则直接展示，模型换算与共享额度说明用原生 details/summary 独立展开。仅购买列表启用紧凑摘要，续费弹窗、购买确认和其他额度组件调用保持原样。
- **订阅重置卡**：迁移 `224`/`225` 保存永久期限明细并按 `group.default_validity_days` 回填旧计数；有效固定期限支付/兑换/管理员分配重复获得改发 `validity_days` 快照卡且不改到期时间，过期则直接重开；消费放弃余期、清零日周月 USD/token 并从点击时重开；旧 `reset-daily` 映射 1 天卡，`manual_reset_credits` 仅保留兼容镜像
- **订阅周期额度**：兼容字段 `monthly_*` 表示当前订阅全期额度，结束时间统一为 `expires_at`；90 天卡使用一小时后显示 89 天 23 小时，第 30/60 天不补额。管理员重置只清额度不延期，延期只改到期时间不伪造额度起点；旧 `align_monthly_reset` / `shift_monthly_reset` 参数兼容接收但不再改锚点。日/周订阅规则和钱包平台月额度不变；不恢复旧版本已清零的历史用量。
- **订阅可用额度筛选**：管理端订阅状态下拉默认选择 `active_available`（“生效中+没用完”）；后端按有效期及当前日/周/全期额度过滤任一额度已耗尽的订阅，无限额订阅保留；周期额度不得套用 30 天自动刷新谓词
- **重置卡提示**：管理端分页/分组订阅列表批量加载 `reset_cards`，展示数量及期限明细；用户端页面顶部汇总永久卡数量，消费后同步更新；不得使用兼容计数代替卡明细。
- **自动重置卡**：用户订阅默认关闭 `auto_reset_enabled`；开启须先说明扣卡与余期影响并确认，关闭可直接保存；设置响应只更新开关，不覆盖重置卡明细。API Key 共用准入层仅在订阅周期到期或日/周/整期额度耗尽时尝试自动消费，日/周自然滚动不扣卡。消费前在订阅行锁内复核开关/额度，单次最多一张；与重开周期、全窗口 USD/token 清零、`auto_consumed` 历史标记同事务；无卡或关闭保持现有拒绝。管理员 `reset_card` 兑换券必须绑定固定期限分组与 1–36500 天；兑换人须已有同分组订阅（可过期），只发卡、不延长期限，失败回滚券状态。迁移 `262_subscription_auto_reset.sql` 仅新增字段，不改历史迁移。
- **订阅重置记录**：管理端与用户端订阅页提供按订阅分页记录；合并已有重置卡消费和迁移 `251_subscription_quota_reset_history.sql` 新建的管理员重置明细。管理员单条/批量重置与记录写入同语句原子完成；用户只读本人记录，管理端可查已撤销订阅，API Key 需要 `subscriptions.read`。不包含自动周期刷新，不回填旧管理员操作。
- **余额券邮件群发**：`/admin/redeem` 向导按 `usage_logs` 最后 API 调用把普通用户分为 1–2 / 2–3 / 3+ 个月未用与从未使用四个互斥分段（多选取并集，默认不选从未使用，单批 ≤1000），支持 `active_7d` / `active_30d`（最后 API 调用在滚动 7×24 / 30×24 小时内，含下界）；多选取并集，同人只入选一次，默认仍只选前三个未活跃段。另有互斥筛选 `zero_balance`（钱包余额恰好为 0，不限最后使用时间，不含负余额）。事务内为每人生成独立余额码，经 leader 锁 Worker 约 1 封/秒发送；邮件模板是可退订通知事件 `redeem.inactive_coupon`（`/admin/settings` 编辑，独立文件 `init` 注册），已退订收件人记为 `skipped`；迁移 `246` 新增两张表，`248` / `253` 放宽批次 `segments` 检查以容纳零余额与近期活跃范围，原生 SQL 仓储、不改上游 Ent schema；`RedeemEmailWorkerRuntime` 须在 `provideCleanup` 中停止。详见 `docs/FORK_VS_UPSTREAM.md` §8.6。
- **用户端批量兑换**：`/redeem` 文本框可一次粘贴多条兑换码（换行、空格或逗号分隔，去重，保留大小写，单次最多 50）。仍逐条调用既有 `POST /api/v1/redeem`；成功项从输入框移除，单条业务失败继续，遇到限流、网络或 5xx 则停止并把未成功的码留在输入框。无新接口、无迁移。详见 `docs/FORK_VS_UPSTREAM.md` §8.7。
- **UI**：首页、认证页和控制台共享清透青 `primary` 色阶（白字主按钮使用 650 → 700，悬停过渡到 700 → `#064f50` 并加深青色阴影；平台、状态和图表分类色独立）、`logo.svg`、Select/ConfirmDialog 替换原生控件
- **导航与订单筛选**：侧栏“文档”显示为“使用教程”，中文“充值/订阅”入口及关联标题/设置文案统一为“购买算力/订阅”；`/orders` 使用全部、待支付、已完成、失败、已退款五个横向状态按钮，切换回首页、重复点击不重复加载，加载期间禁用切换；保留原有状态值、支付与退款逻辑。
- **登录页公开配置**：通过 `appStore.fetchPublicSettings()` 复用注入配置、缓存与在途请求；不得恢复独立重复请求导致弱网下注册/找回密码入口消失，注册开关与后台模式限制保持不变。
- **CC Switch 导入品牌**：`/keys` 的 Codex 内嵌配置以站点名生成 `model_provider`、对应配置节和显示名；TOML 键名安全引用，空名回退 `sub2api`，与 Codex 内置保留 ID 同名时仅内部 ID 加 `-custom`，不得恢复硬编码品牌。
- **密钥可用模型**：`/keys` 行操作支持“查看可用模型”，所有平台使用所选密钥查询网关 `/v1/models`，按后端账号映射与分组授权展示并支持复制；Antigravity 不得改用会遗漏自定义别名的静态专用目录，不得用管理员候选名单或前端默认模型代替，不经面板 JWT 客户端，关闭/切换时取消旧请求，移动端操作项和模型标签可换行。
- **控制台顶栏**：`AppHeader.vue` 保留 64px 布局高度，按实际可用宽度收起服务文字或合并到「更多」。可用余额保持美元两位小数并增加千分位；保留冻结、订阅和模型广场开关。
- **客服入口**：`/admin/settings` 的客服微信号旁可上传二维码；顶栏与 `/login`、`/register`、`/email-verify` 共用 `SupportContact.vue`，仅顶栏使用 22px 无底色绿色微信图标，顶栏可用宽度超过 850px 时在微信图标下方显示微倾斜的珊瑚色「有问题找」对话气泡，尖角指向图标（悬停、键盘聚焦或弹窗打开时隐藏）；支持悬停预览、点击开关、Esc/外部点击关闭。注册页和有效会话的邮箱验证页用左侧珊瑚红箭头指向提示语，右侧为绿色客服微信按钮；验证页提示先查垃圾邮件。登录页保持原样，未配置客服时隐藏入口。
- **ProxyAdBanner**：已移除
- **用量缓存命中率**：`/admin/usage` 与 `/usage` 共用 `UsageTable`，费用下方显示缓存命中率，口径为缓存读取 /（普通输入 + 缓存写入 + 缓存读取）；不含输出，不重复累加 TTL 明细。保留两位小数，无命中显示 `0.00%`，无输入显示 `—`，复用中英文翻译并支持深色模式。

---

## 3. 合并冲突高危区（上游常改 + Fork 已改）

改动或 merge 上游时**先读现有实现**，禁止 blindly 采用上游版本覆盖：

```
backend/cmd/server/wire.go
backend/cmd/server/wire_gen.go
backend/internal/domain/constants.go
backend/internal/handler/admin/account_handler.go
backend/internal/service/account_test_service.go
backend/internal/service/account_usage_service.go
backend/internal/payment/types.go
backend/internal/payment/provider/factory.go
backend/migrations/157_user_platform_quotas_add_grok.sql
backend/migrations/159_create_ip_bans.sql
backend/migrations/160_extend_access_ban_rules.sql
backend/internal/service/ip_ban_service.go
backend/internal/server/middleware/ip_ban_guard.go
backend/internal/service/auth_service.go
frontend/src/types/index.ts
frontend/src/types/payment.ts
frontend/src/i18n/locales/zh.ts
frontend/src/i18n/locales/en.ts
frontend/src/views/user/PaymentView.vue
frontend/src/views/admin/IpBansView.vue
frontend/src/components/common/VersionBadge.vue
backend/internal/server/routes/gateway.go
backend/internal/handler/admin/group_handler.go
backend/internal/service/subscription_service.go
backend/internal/service/user_subscription.go
backend/internal/service/user_subscription_port.go
backend/internal/repository/user_subscription_repo.go
backend/internal/service/payment_fulfillment.go
backend/internal/service/redeem_service.go
backend/internal/handler/subscription_handler.go
backend/internal/handler/dto/types.go
backend/internal/handler/dto/mappers.go
backend/internal/server/routes/user.go
backend/internal/server/middleware/audit_log.go
backend/migrations/224_create_user_subscription_reset_cards.sql
backend/migrations/225_backfill_user_subscription_reset_cards.sql
frontend/src/api/subscriptions.ts
frontend/src/types/index.ts
frontend/src/views/user/SubscriptionsView.vue
frontend/src/i18n/locales/zh/misc.ts
frontend/src/i18n/locales/en/misc.ts
```

**Wire 注入顺序**：`kiroTokenProvider` **在前**，`grokTokenProvider` **在后**；`IPBanService` 须注入 `AuthService`。

---

## 4. 迁移红线

历史 `157` 的 `user_platform_quotas.platform` CHECK 必须保留原文：

```sql
CHECK (platform IN ('anthropic', 'openai', 'gemini', 'antigravity', 'kiro', 'grok'))
```

上游 `157` 原版仅加 `grok` 会**丢掉 kiro** — merge 后必须复核。

新增 `237_add_minimax_platform.sql` 的 `user_platform_quotas.platform` 与 `composite_model_routes.target_platform` CHECK 必须同时包含 `kiro` 与 `minimax`；不得因上游新增平台丢失历史 Kiro 行。监控 provider 按官方范围，不新增 Kiro 监控。

新增 `238_opencode_go_platform.sql` 的 quota/Composite CHECK 必须同时包含 `kiro`、`minimax`、`opencode_go`；监控仍按官方范围。`238_purge_unlimited_user_platform_quotas.sql` 删除三档 USD 限额全 NULL 的历史行，上线前必须备份验证，不自动执行迁移。

新增 `241_add_typesafe_platform.sql` 的 quota/Composite CHECK 必须同时包含 `kiro` 与 `typesafe`，不新增 TypeSafe/Kiro 监控。`241_add_payment_order_bonus_amount.sql` 的赠送 USD 已包含在订单 amount 内；仅余额充值参加优惠，订阅永久重置卡不变。历史 SQL 禁止修改；不自动执行迁移。

v0.2.15 新增 `242_drop_platform_check_constraints.sql` 删除 quota/Composite 的平台 CHECK，改由 `domain/platforms.go` 与应用校验同源维护，必须登记 Kiro。历史 SQL 不改，不自动执行迁移；监控 CHECK 不变。

v0.2.16 新增 `242_group_i18n.sql` 与既有 `242_drop_platform_check_constraints.sql` 按完整文件名并存；`243`/`244`/`245` 仅新增 Gemini 显式缓存表及渠道计费、修改租约列。历史 SQL 不改，不自动执行迁移。

v0.2.18 新增 `246_enable_gemini_image_generation_groups.sql`，按完整文件名与 Fork 的 `246_redeem_email_campaigns.sql` 共存；仅将存量 Gemini/Antigravity 分组生图开关置为开启以兼容升级前行为，不改 composite/Kiro。历史 SQL 不改，不自动执行迁移；部署前备份并核验开关状态。

v0.2.17 无新增迁移。退款待确认审计新增已扣款保留及来源重置卡字段；回退旧版本前须结清此类 pending 退款，避免旧程序误解扣减状态。

`248_redeem_email_zero_balance_segment.sql` 只放宽余额券批次 `segments` 检查，允许单独的 `zero_balance`；不修改 `246`，不自动执行迁移。

`253_redeem_email_active_segments.sql` 允许 `active_7d` / `active_30d`，保留零余额互斥与全部历史范围；仅新增迁移，不修改历史 SQL，不自动执行生产迁移。 搜索与建批请求的 binding 白名单必须同步支持全部范围，多选上限为 6；HTTP 回归须覆盖服务端公布的每个选项及六项组合，不能只测 service/repository。

v0.2.20 新增 `249_mcp_oauth.sql`，仅创建 MCP OAuth 授权与凭据摘要表；MCP 默认关闭，需显式 `mcp.public_url`。新 MCP/OAuth 入口必须挂 Access Ban，普通 IPBanGuard 命中后必须 Abort 以阻止下游操作；邮箱精确黑名单不得替代 Fork 的格式校验与后缀封禁。历史 SQL 不改、不自动执行迁移。

v0.2.21 新增 249_add_usage_logs_api_key_cost_index_notx.sql（与 MCP 249 同号、不同完整文件名）及 250_openai_cache_write_ttl.sql。保留 Kiro credits 和新增 30m/12h 字段的 65 参数接线；历史 SQL 不改，不执行迁移。上线前备份并验证大表并发索引、失败索引重试和可空 12h 价卡兼容性。

v0.2.21 缓存 TTL 完整性补丁：HTTP、WS v2 与 ResponsesUsage 类型转换共用严格解析；WS 逐轮/累计、Messages/Chat 转换均须保留 30m/12h。聚合 token 与 TTL 桶作为同一快照替换，缺失/非法明细回退通用价，不沿用旧桶；不得丢失 Kiro credits 或改变其计费口径。

v0.2.22 新增 `251_group_force_openai_ultrafast.sql`、`251_group_usage_rollup_nonblocking_build.sql`，与 Fork `251_subscription_quota_reset_history.sql` 按完整文件名并存。合并扣费必须同时累计 USD 与 token（含零金额请求），复用全期额度 SQL，不恢复 30 天重置。新增通道须在 Wire 清理时停止；历史 SQL 不改、不执行迁移。

Access Ban 迁移顺序：`159` 建表 → `160` 扩展 rule_type / ua_pattern，**不可删除或回退**。

订阅重置卡迁移顺序：`224` 建永久明细表 → `225` 按分组默认期限回填历史 `manual_reset_credits`；同步时不得恢复有效固定期限购买/分配顺延，也不得删除旧 `reset-daily` → 1 天卡和兼容镜像。

---

## 5. 与官方已 merge、不算 Fork 独开发的特性

- **上游 PR #8139 定点合入（2026-10-21）**：完整应用 `e068c3d02ff8664c1142d5f7c51a05a82f75ad3d` 的 3 文件增量（+15/-1），将 `response.queued` / `response.metadata` 纳入共享元数据分类，保留实际输出前的过载重试与切号，覆盖普通 SSE、透传及 WS→HTTP 回归测试。未知事件与实际输出后禁止重放的边界保持不变；未引入其余上游提交，不调整重试预算、调度策略、版本或迁移。

以下来自官方 v0.1.142+，勿误当 Fork 独有而重复实现或删除：

- v0.2.23：GPT-6.2 Sol/Astra 模型与套餐档位、渠道 Ultra Fast 倍率、缓存写入与读取分桶，以及 OpenAI 首段输出前的空闲切换预算。迁移 `252_channel_pricing_ultrafast_multiplier.sql` 不回写旧价格。Fork 继续保留生图工作台和 Kiro credits。
- v0.2.22：Ultra Fast 分组策略、Vertex us/eu 多区域与 Gemini Carbon、透传模型白名单、按用户合并扣费、调度快照与 JSON 热路径优化，以及协议、配额、退款和统计修复。官方目标 `b0fa9f3e6eeab1968a53e1289b69daa4bb40ca2b`，187 commits / 340 路径 / +20,708/-1,652；官方 VERSION 为 0.2.21，Fork 设为 0.2.22。保留全部定制，新增两份 251 SQL 与订阅重置历史 251 并存；历史 SQL 不改，不执行迁移。验证见 `openspec/changes/sync-upstream-v0-2-22/`。
- v0.2.21：Claude Fable/Mythos 5.2、OpenAI 30m/12h 缓存写入计费、自适应请求体内存预算、账号/API Key 页面性能、EasyPay 退款成功码及认证/协议/调度修复。官方目标 10ba8f9b4dc2e6023d4a9879ab77b21841babd10，82 commits / 200 files / +6,699 / -541；官方 VERSION 仍为 0.2.20，Fork 设为 0.2.21。同步 199 个非部署配置路径（含版本），保留全部定制和初始 3 个未提交兑换文件；新增两个 SQL 仅交付、不执行，315 份历史 SQL 不变。验证见 openspec/changes/sync-upstream-v0-2-21/。
- v0.2.20：管理 MCP/OAuth、管理员密钥权限扩展、精确邮箱黑名单、图片尺寸分流与 GPT Image 2.6、资源预算/JSON 热路径优化及协议兼容修复。官方目标 `dab829a4e9b7d1cc307189aea8b0319eb29e29d0`，112 commits / 459 files / +29,482 / -1,457；官方 VERSION 仍为 0.2.19，Fork 设为 0.2.20。保留全部 Fork 定制及同期批量兑换码功能；新增 `249_mcp_oauth.sql` 仅交付、不执行，历史 SQL 与部署配置不变。验证见 `openspec/changes/sync-upstream-v0-2-20/`。
- v0.2.19：管理员 API Key、按张图片计费、GPT-6.1 Terra、Grok 模型诊断及 Gemini/计费修复；新增 247/248 SQL 与 Fork 同号迁移共存。
- v0.2.18：Vertex service_account 配额、Gemini/Antigravity 生图门禁、流式断连计费与错误收尾、Codex 过载恢复和身份收敛、调度快照/模型映射优化、Grok Fast 定价及图片/工具兼容修复。目标 `ac1b8f1271be0d674fa6f074403c1410f30a3a81`，45 commits / 114 files / +7,482 / -566。官方 VERSION 仍为 0.2.17，Fork 设为 0.2.18；Go 1.27.3、DOMPurify 3.4.17、follow-redirects 1.16.1 随上游升级。新增 `246_enable_gemini_image_generation_groups.sql` 与 Fork 246 邮件迁移并存，历史 SQL 不改、不执行迁移。保留全部 Fork 定制，含 nianzs Kiro 增量、零余额群发和 PR #8139；Kiro Responses credits 继续在新流式收尾中累计。验证见 `openspec/changes/sync-upstream-v0-2-18/`。
- v0.2.17：Gemini 4 Argon、思考档位/摘要透传、OpenAI API Key 搜索模拟、GPT-5.5 订阅退役处理、Responses created_at、协议与模型目录修复、EasyPay 上游确认、Stripe 快照恢复和退款 pending 保留扣减。目标 `060d0160417782cd962a0c7f460f6cd4565d4916`，48 commits / 153 files / +7,035 / -808。官方 VERSION 仍为 0.2.16，Fork 设为 0.2.17。无新增迁移或依赖，历史 SQL 不变；部署示例不改。保留全部 Fork 定制，包括代理故障拒绝直连、邮件样式及未活跃用户余额券群发。搜索保留 Kiro 缓存计量和 Anthropic OAuth 原生边界；退款 pending 审计保存来源卡，成功终结事务中作废，失败保留。验证见 `openspec/changes/sync-upstream-v0-2-17/`。
- v0.2.16：Claude Haiku 5.5、Gemini 显式上下文缓存、Vertex API Key / 模型同步、AI Studio `AQ.` Key、临时不可调度作用范围、分组多语言和运维账号列，以及 Responses 回退、图像限流、401 规则和支付倒计时等修复。目标 `01842576b3d5c1e2545b5a99ad555d36e28ed306`，79 commits / 213 files / +13,886 / -727。官方 VERSION 文件仍为 0.2.15，Fork 设为 0.2.16。新增 `242_group_i18n.sql` 与既有 `242_drop_platform_check_constraints.sql` 并存，并新增 `243`/`244`/`245`；历史 SQL 不变。Kiro 字段索引保留在分组 `i18n` 之后，缓存存储费继续使用冻结 `pricingAt`。验证见 `openspec/changes/sync-upstream-v0-2-16/`。
- v0.2.15：统一平台目录、Command Code/Cline、多协议模型路由与发现、Anthropic 缓存/签名、Responses 工具历史、WS 每轮分组计费与图像用量、监控 TPS 和前端生命周期修复。目标 f2669c8cf62555cd92389b3f55920e9e6e7c6ff2，146 commits / 278 files / +19,277 / -1,241。Kiro 登记到共享目录，保留 XorPay、Access Ban、审计、永久重置卡、Ops、品牌和支付定制。新增 242 迁移仅交付，历史 SQL 不变；Go 1.27.2 与已有依赖安全升级同步到构建配置。验证见 openspec/changes/sync-upstream-v0-2-15/。
- v0.2.12–v0.2.14：TypeSafe Jev System One 原生平台、充值赠金/折扣阶梯、账号优先级快捷调整、API Key 分组排序；验证码原子限次/密码重置单次消费、Antigravity 错误脱敏、匿名订单限流、API Key 删除后的用量结算、EasyPay 回调防伪、新装管理员校验与 Codex 模型发现修复。目标 commit `0363b8cdba8cec3e2ba4b2dbd49c4481143fa55d`，47 commits / 176 files / +6,801 / -475；合入 168 个非部署路径，8 个部署路径保持原样。新增两个 `241` SQL，平台约束同时保留 Kiro 与 TypeSafe；301 个历史 SQL 不变。前端 Axios/Vue/source-map-js 跟随上游安全升级；全部 Fork 定制保留。验证见 `openspec/changes/sync-upstream-v0-2-14/`。
- v0.2.11：余额在途请求预留、API Key 创建数量/频率限制、Claude 原生额度重置操作、GPT-6.1 Sol、Astra Ultrafast、Codex 远程模型目录/订阅档位识别，以及 Claude Code only 分组兼容入口降级修复。目标 commit `96f4c115c9749078f90cbf210a01d39baf3f53b6`，23 commits / 90 files / +5,146 / -296；官方 VERSION 仍为 0.2.10，Fork 设为 0.2.11。合入 89 个非部署路径，部署示例保持原样；无新增迁移/依赖。保留全部 Fork 定制；原生 Claude 重置与订阅永久重置卡独立。验证见 `openspec/changes/sync-upstream-v0-2-11/`。
- v0.2.10：Sonnet 5.5 多协议支持、Claude 原生重置额度查询、风控用户白名单、仪表盘费用趋势，以及流式用量、聚合 WS 路由、工具重写、模型白名单映射和 Antigravity 保活修复。目标 commit `2f3fed2fdb0787141294cec81487a5df30426f7f`，33 commits / 118 files / +3,759 / -332；官方 VERSION 仍为 0.2.9，Fork 设为 0.2.10。无新增迁移/依赖。保留全部 Fork 定制、默认今天的仪表盘日期、Kiro credits 与历史模型兜底价格；Claude 原生额度查询与订阅重置卡独立。验证见 `openspec/changes/sync-upstream-v0-2-10/`。
- v0.2.9：模型白名单任意位置通配符、协议转换/推理/工具参数恢复、客户端断开 499、账号长上下文成本开关、渠道图片价格继承、Free Fast 零成本日志，以及 OpenAI 配额重置/WS、Antigravity、模型广场视频倍率和 CC Switch 修复。目标 commit `4c00df2e0183e2c70b7fa8ba45914205e36aad0c`，70 commits / 117 files / +3,133 / -378；官方 VERSION 仍为 0.2.8，Fork 设为 0.2.9。无新增迁移/依赖；三个部署配置未同步。保留全部定制及冻结 pricingAt、请求 context、单次推理倍率和 DeepSeek 峰谷计价。验证见 `openspec/changes/sync-upstream-v0-2-9/`。
- v0.2.8：OpenCode Go 用量窗口、Claude Code 版本同步、reasoning effort 分级计费、月度备份归档、线下提现幂等、Codex 推荐/积分、TypeSafe 内容审核、GPT-6 Sol/Luna 与 Claude Opus 5.5，以及网关/调度/前端修复；新增迁移 `238b`/`239`/`240`，继续保留 Kiro/XorPay/Access Ban/订阅重置卡/Ops/VersionBadge/UI 定制。
- v0.2.7：Seedance Ark 原生视频任务、插件宿主 KV/账号目录与只读状态桥、兑换记录分页，以及 Antigravity/Gemini/DeepSeek/Anthropic、国产配额 403 暂停、OAuth 刷新、用量汇总和支付/交互修复。精确增量 71 commits / 131 files / +7,283 / -446，目标 commit `aea725f2ea644d5592d0bbb1d63b607efa7e200a`；官方 VERSION 为 0.2.5，本 Fork 设为 0.2.7。298 个历史 SQL 不变，无新增迁移。保留全部 Fork 定制；新 Seedance 根路由继续经过 Access Ban；插件账号目录在 Wire provider 中接线，支持重新生成。插件身份解析拒绝非 active 账号，避免禁用后通过旧账号 ID 获取凭据。严格从 v0.2.5 同步，不恢复官方 v0.2.7 已不包含的 Codex 票据模块。验证见 `openspec/changes/sync-upstream-v0-2-7/`。
- v0.2.5：OpenCode Zen/GO、多协议原生 Codex Images、API Key 服务商筛选与批量编辑、订阅批量操作、站点计费模式、注册确认密码及模型查询，并合入配额、认证、订阅并发、Antigravity/OpenAI/Grok/监控等修复。精确增量 197 commits / 447 files / +23,038 / -1,538，目标 commit `86f93c28ee34cc74b629dafb748bd5ac5ca8c5ea`；官方 VERSION 为 0.2.4，本 Fork 设为 0.2.5。新增两个 `238` 迁移，平台 CHECK 同时保留 Kiro 与 OpenCode，296 个历史 SQL 不变。批量删用户复用 Fork 接口；延期行锁保留月窗口对齐，固定期限重复分配仍发重置卡。全部定制保留；六个部署配置路径未同步，不执行真实迁移或部署。实施与验证见 `openspec/changes/sync-upstream-v0-2-5/`。
- v0.2.4：MiniMax 多协议平台、Grok 媒体资格控制、OpenAI 周成本估算与 Image 2.5、监控用户排行开关、支付帮助 Markdown，以及代理备用关系/部分更新、流式取消、HTTP/2 保活、渠道跨实例缓存和 Ops 日志保留修复。精确增量 70 commits / 266 files / +5,696 / -726，目标 commit `5de5e2bed035d43591a2e10e51f420ef6a84eb98`；官方 VERSION 为 0.2.3，本 Fork 设为 0.2.4。新增 `237_add_minimax_platform.sql` 的配额/Composite 约束同时保留 Kiro 与 MiniMax；295 个历史 SQL 不变。保留全部定制，管理端 Badge 继续显示 Kiro，用户端仍显示 Claude；不执行真实迁移或部署。实施与验证见 `openspec/changes/sync-upstream-v0-2-4/`。
- v0.2.3：Ollama Cloud DeepSeek 跨 Chat Completions/Responses/Messages 输出上限及 Anthropic Bearer 鉴权修复、账号测试模型显示名补全，以及 `236_group_model_allowlist_repair.sql` 白名单列收敛修复。精确增量 9 commits / 22 files / +1,517 / -24，目标 commit `8fa67d477d6651a744754392a8982ea589c26ae6`；官方 VERSION 仍为 0.2.2，本 Fork 设为 0.2.3。4 个重叠代码文件保留全部原有 Fork 差异，历史迁移不变；本次不执行数据库迁移或部署。
- v0.2.2：分组模型白名单、简易模式基础分组、Codex 固定账号标准模型发现、Astra Ultra/Pro 兼容与推理拒绝映射；支付/管理员发货隔离公共兑换失败计数，备份迁移 advisory lock，以及 WS、Claude、Grok、Gemini/GLM/DeepSeek 计费和前端修复。新增 `235_group_model_allowlist.sql`，旧展示配置更名后同时限制实际请求，上线前必须审核已启用配置。精确增量 102 commits / 261 files / +13,430 / -2,005，目标 commit `5485f368b29d05adb95a00f71801c7c23d8f48af`；全部 Fork 定制保留，根路径路由 helper 必须包含 Access Ban，重置卡 PurchaseSource 不得丢失。
- v0.2.1：Codex 固定账号模型目录、GPT-6 Astra/ultrafast、上游请求 ID 与账号精简列表、图片 URL 转 Base64、定价文件热重载、Claude CLI 版本覆盖/max 推理倍率，以及 WS 续聊、会话槽释放、渠道调度、Ops 代理归因、Alipay 待支付补偿等修复。新增四个 `232`/`233`/`234` 迁移，与 Fork 历史迁移按完整文件名并存。精确增量为 82 commits / 297 files / +12,622 / -1,033，目标 commit `578785ee7fb35030b094b69624efe25670a36f5f`；保留全部定制，精简账号 DTO 必须保留 Kiro 六个运行/配额状态字段，账号统计保留冻结计价时刻且 max 倍率只计算一次。
- 用户端用量分析与管理员对齐（`UsageView`、`request_type`）
- 订阅支付金额显示修复
- `prefer_soonest_reset` 调度、`affiliate` 订阅返佣
- 注册邮箱后缀白名单（`registration_email_suffix_whitelist`）
- Grok 官方 OAuth / gateway（Fork 仅补齐与 Kiro 并存口径）
- OpenAI Spark 链接型影子账号、Grok media 路由、Anthropic dateline 归一化、Sonnet 5 适配
- 代理/兑换码批量删除（`BatchDeleteProxies` / `BatchDeleteRedeemCodes`）— **用户批量删除为 Fork 工作区新增**
- v0.1.158：用户限额批量修改、分组一键复制、Grok 上游端点快捷切换及 OAuth / WebSocket / 图片链路修复
- v0.1.159：OpenAI 独立搜索 API Key 调度修复、客户端 IP 识别统一、Grok Free 函数工具缓存、Stripe 按需加载与 API Key 上游跳转
- v0.1.160：OpenAI 兼容提示词安全审计、Grok 媒体账号隔离、被动图片 namespace 权限修复、S3 配置 step-up TOTP 与审计事件筛选删除
- v0.1.161–v0.1.162：安全开关默认关闭、客户端 IP 解析可配置、异步生图对象存储后台配置、Grok 工具缓存与受保护视频代理、OpenAI/Codex 兼容修复
- v0.1.163：分组级 OpenAI 推理策略、Grok `/responses/compact`、Redis ACL 用户名、优雅关停用量清理、调度/计费/SSE/移动端修复
- v0.1.164：聚合分组、Ollama Cloud 用量同步、支付宝移动端深链，以及 OpenAI/Grok/计费/审计修复；Fork 额外支持聚合分组显式路由到 Kiro
- v0.1.165–v0.1.168：Live WS、面板限流、Passkey、模型广场等官方能力（详见 `FORK_CUSTOMIZATIONS.md`）
- v0.1.169：上游 URL 路径片段校验（安全修复）、代理断流熔断 fail-open、glm-5.2 定价与订阅到期标签修复；Fork 保留 Access Ban / Kiro→Claude / XorPay
- v0.1.170：分组利润控制、API Key 全平台上游倍率探测/自动同步、利润预演工具，以及 Anthropic 部分用量计费、OpenAI/Grok/订阅窗口等修复；Fork 保留 Kiro 粘性 TTL、Access Ban / Kiro→Claude / XorPay 与自定义批量操作交互
- v0.1.171：腾讯天御/阿里云验证码 2.0 三选一门禁、Codex 身份与版本同步、composite 推理强度、OpenAI reset credit 缓存、退款强制确认与 Stripe 幂等、订阅并发锁、token refresh 单飞、计费失败留痕、Messages/WS/调度/模型广场等修复；Fork 叠加保留全部既有定制
- v0.1.172：安全加固、上游响应模型审计（迁移 `194`/`195`）、订阅日额度午夜重置、金额 `NUMERIC(20,8)` 量化，以及网关、模型、验证码、Ops 等修复；官方 tag 内 VERSION 仍为 0.1.171，本 Fork 按 release tag 设为 0.1.172，并保留全部 Fork 定制
- v0.1.173：Grok SSO/refresh/跨实例会话，媒体 Voice、搜索计费与调度，渠道监控 V2，邮箱域名限量注册，以及 Gemini/OpenAI 集中修复；包含迁移 `194`–`206`、`217`–`220` 和安全默认变化，并继续保留 Kiro/XorPay/Access Ban、Kiro→Claude、VersionBadge、GLM 与支付定制
- v0.1.175：Codex OAuth 设备指纹收敛、按上游响应模型计费、大文件备份分卷上传/恢复，以及 OpenAI/Grok/Gemini/WS/审计等集中修复；官方无 v0.1.174 tag。官方 tag 内 VERSION 仍为 0.1.173，本 Fork 按 release tag 设为 0.1.175，并继续保留全部 Fork 定制
- v0.1.176：Grok 4.6 / JWT 订阅档位、分组逐模型定价（`model_pricing` + `long_context_pricing_enabled`）、原生 `POST /x_search`，以及备份 leader 锁、渠道缓存、定价冲突、Responses 探测、Realtime 音频计费等修复；新增迁移 `221`。官方 tag 内 VERSION 仍为 0.1.175，本 Fork 按 release tag 设为 0.1.176。Gateway `/x_search` 保留 Access Ban；分组 `oneof` 仍含 `kiro`
- v0.1.179：国产供应商自适应 API 协议、Composite 支持 Codex/Kimi/智谱/DeepSeek、渠道服务层级/上下文区间倍率、可配置代理探测目标、`/v1/responses/input_tokens` 与用量聚合优化；新增迁移 `226_add_usage_log_effective_model_indexes_notx`、`227_composite_routes_add_cn_providers`、`228_channel_pricing_multipliers`；长上下文计费门控改为分组或账号任一开启即生效；Fork 额外将 Kiro 保留在全部共享平台目录、Composite 路由/定价与调度快照中
- v0.1.180：OpenAI 重置卡按用量阈值自动使用、Fast mode `service_tier` 全链路计费、模型列表响应读取上限、模型广场阶梯/分时定价、Ops 错误返回列表和实验性 OAuth 出站传输插件；新增迁移 `229_plugins` / `230_plugin_artifacts`；Fork 继续保留 Kiro 在共享平台目录与 Wire 注入中的位置，并保留 XorPay、Access Ban、订阅重置卡与 UI 定制
- v0.2.0：分组级 OpenAI 强制/免费 Fast、按模型 reasoning effort 映射和超限拒绝/降级、Kimi 原生 Responses、Claude Fable 5.1、无 call ID 自动化启动，以及 WS terminal event、404 model_not_found、Anthropic fallback beta、API Key 缓存身份和 scheduler passthrough 修复；新增 `232_channel_cache_write_1h_pricing.sql`、`232_group_force_openai_fast.sql`、`232_group_reasoning_effort_over_limit.sql`、`233_group_free_openai_fast.sql`。精确增量 `2ac784c51a5d0925b324efef2ba6b3446c364781..aa236488351eb71e120fc2b6fb32e36b0374c918` 为 60 commits / 148 files / +4,926 / -543，tag object 为 `dd07c4d8d484878e617c945cc8bacc304a5a6560`；Fork 继续保留全部定制
- v0.1.185：价格目录支持 `pricing.override_file` JSON 补丁，长上下文阶梯计价改由目录驱动，Codex 快速模型展示 priority service tier；账号统计统一使用模型定价策略与 DeepSeek 峰谷价格，并修复数据库启动重试、OpenAI WS 空闲连接回收、Codex 图像能力/禁用账号筛选、API Key instructions、ctx_pool 容量错误和 delegation bootstrap；无新增迁移，Fork 继续保留全部定制
- v0.1.184：Codex 路由模型目录与能力同步、公共分组访问限制、原生 compaction 和映射前推理强度用量记录、智谱团队 GLM Coding Plan 用量、国产三家平台 Ollama Cloud 用量窗口、OpenAI 图像工具冷却与可配置 TTFT；新增三个 `231_*` 迁移，并修复 OpenAI/WS/Anthropic/Grok/支付/SMTP/计费链路；Fork 继续保留 Kiro/XorPay/Access Ban、提示词审计、订阅重置卡、Ops、VersionBadge、GLM 标签和 UI/支付定制
- v0.1.183：OpenAI OAuth 配额耗尽 429 按重置时间暂停、Codex `session-id` 粘性与容量溢出绑定保护、Responses custom tool ID 修复；Kimi 并发 403 临时冷却；邮箱换绑别名/并发保护；Antigravity 64K 上限与频道监控 V2 Composite SQL 修复。无新增迁移。官方 tag 内 VERSION 为 0.1.182，本 Fork 按 release tag 设为 0.1.183，并继续保留全部定制
- v0.1.182：OpenAI Responses Lite 统一 OAuth/API Key/HTTP/WS 处理并固定并行工具调用、保留数值精度；OAuth 图片生成原样保留用户提示词；OpenCode Go 正确解析用量重置时长；Anthropic 缓存创建明细去重计费；Antigravity 修正 Sonnet 4.5 兼容路由并保留显式 4.5；Composite 支持 Kimi Code K3；渠道监控 V2 将 Composite 错误归属到真实账号平台；余额充值完成后刷新用户余额。无新增迁移。官方 tag 内 VERSION 仍为 0.1.181，本 Fork 按 release tag 设为 0.1.182，并继续保留全部定制
- v0.1.181：Gemini 工具 schema 清理 `deprecated` 并规范化 enum，Responses Lite 保留 `additional_tools` 所需的 `parallel_tool_calls=false`，Responses 拒绝字段重试按同类 input item 批量移除无效 status，Grok 统一使用官方 CLI User-Agent / 0.2.120 身份；无新增迁移。官方 tag 内 VERSION 仍为 0.1.180，本 Fork 按 release tag 设为 0.1.181，并继续保留全部定制
- v0.1.178：新增 Kimi/智谱/DeepSeek 多协议供应商、渠道监控配额模式、渠道模型分时倍率、OpenAI Team 联动熔断和账号批量设置，并集中修复 Codex/Gemini/Claude/Ops；官方迁移 `224_user_platform_quotas_add_cn_providers`、两个 `225_*` 与 `226_channel_monitor_quota_mode` 与 Fork 订阅重置卡 `224`/`225` 按完整文件名并存；全部 Fork 定制继续保留
- v0.1.177：迁移 `222`/`223` 引入分组用量日汇总并跟随服务端配置时区，分组统计提供 `today` / `yesterday` / `total`；Codex 适配 remote compaction v2 与会话级 beta header，回传 `x-codex-turn-state` 并防止跨账号回显，指纹收敛默认改为 opt-in；修复 Grok 长上下文计费、带版本媒体模型识别和账号页自动刷新偏好。官方 tag 内 VERSION 是 0.1.176，本 Fork 按 release tag 设为 0.1.177，并完整保留 Kiro/XorPay/Access Ban、提示词审计、套餐续期、Ops、UI 品牌等全部定制

---

## 6. 开发工作流

1. 读任务 → 读 `docs/FORK_VS_UPSTREAM.md` 相关章节 → 读目标文件
2. 结构分析优先 CodeGraph（若可用）
3. 最小 diff；不扩大改动面；不做无关格式化
4. 新增 Fork 定制 → 更新 `docs/FORK_VS_UPSTREAM.md` 与本文件摘要
5. 验证：
   - 后端：`go build ./...`、`go vet ./...`、相关 `go test`
   - 前端：`pnpm vitest run`、`pnpm typecheck`
6. 文本文件 UTF-8，交付前检查中文乱码

---

## 7. 同步上游

v0.2.35 同步批量生图单张定价、网关流式响应、渠道 24 小时可用率、分组校验及导出修复。批量图片的限制检查和报价共用渠道快照，渠道读取失败时拒绝报价。分组选择兼容 Antigravity 混合调度，Kiro 仍按独立平台校验。保留充值赠金的媒体排除规则、余额保护及私密工作台隔离。无迁移或依赖变化。见 [同步验证](openspec/changes/sync-upstream-v0-2-35/verification.md)。

v0.2.34：合入渠道限制诊断、WS 调度、协议转换、镜像图片去重、风控和管理端修复。保留三条空池路径的 Kiro 429 冷却恢复，避免将短暂不可用误判为渠道限制。`255_recreate_ops_alert_silences.sql` 与 `255_weighted_token_subscriptions.sql` 按完整文件名并存，不改历史 SQL。见 [同步验证](openspec/changes/sync-upstream-v0-2-34/verification.md)。

v0.2.33：合入上游拒答风控、流式故障切换、推理与音频兼容、Gemini 搜索计量、支付履约和密码重置域名白名单。保留 Kiro/XorPay/Access Ban、私密工作台隔离、订阅与 UI 定制；私密拒答不得通过增量或终态重新收集原文。两个 `254_*` 迁移按完整文件名并存。见 [同步验证](openspec/changes/sync-upstream-v0-2-33/verification.md)。

v0.2.32：加入 Claude Opus/Sonnet 5.6、Composite 无可用账号错误规则、OpenAI Codex/MiniMax 图像与协议修复、国产模型目录/兜底价格、OAuth PKCE 与会话存储测试、分页下界说明及账号/余额竞态修复。保留 Fork 的 Kiro/XorPay/Access Ban、私密内容隔离、订阅/计费及品牌定制；无新增数据库迁移。见 [同步验证](openspec/changes/sync-upstream-v0-2-32/verification.md)。

v0.2.31：合入进程级热重载、Gemini Interactions、Nano Banana 3 SVG/分层与 8K 定价、OpenAI API Key 显式启用 `video_read` 中继、SearchApi、风控和网关修复。保留私密工作台内容隔离、永久 Token 计费快照、Kiro 粘性时长和订阅全期用量。新增 `253_group_image_price_8k.sql`，与 `253_redeem_email_active_segments.sql` 按完整文件名并存。见 [同步验证](openspec/changes/sync-upstream-v0-2-31/verification.md)。

v0.2.30：默认关闭的 OpenAI OAuth MP4 暂存与 `video_read`、OAuth 模型目录增强、Composite 的 CC Switch 客户端选择、Anthropic 断连结算及调度/协议修复。余额提醒读取实扣事务的前后余额；私密工作台请求的错误原文不进入断连日志。无新增迁移。见 [同步验证](openspec/changes/sync-upstream-v0-2-30/verification.md)。

v0.2.29：支持 GPT-6.3 Astra、按实际转发模型冷却、OpenAI OAuth 自动重置窗口选择及自定义中转 API Key 的 default 档位计费选项。账号自动重置与 Fork 订阅重置卡独立；保留 Vertex 地区选择、Kiro、计费、工作台及教程定制。Go 1.27.5，`x/text` 仍为直接依赖，无 SQL 变化。见 [同步验证](openspec/changes/sync-upstream-v0-2-29/verification.md)。

v0.2.28：合入跨平台 Composite 账号池、独立 Ollama Cloud 平台、Codex zstd 与可选上游 gzip、Gemini Responses 会话/搜索、GPT Image 2.6 统一图片与遮罩、Simple 分组隔离、WS 队列/续链、CC Switch HTTP/WS、代理搜索及迟到支付恢复等能力。保留 Kiro、XorPay、Access Ban、余额不透支、全期额度/永久重置卡/永久 Token、双工作台、分组批量排序、教程和品牌定制。Kiro 继续走专用协议及 credits，Gemini 私密请求禁止读写共享会话缓存，余额提醒使用实扣金额。 新增 `243_ollama_cloud_channel_monitor_provider.sql` 与旧同号文件并存；历史 SQL 和部署配置不改。验证见 `openspec/changes/sync-upstream-v0-2-28/verification.md`。

v0.2.27 合入按账号配置的内容审核、Codex 模型目录 ETag 与隐藏自动模式、网关退避提示、WS 回放内存限制、用量导出和 Gemini 计价更新。私密工作台请求沿用同步审核并隔离共享缓存。用户用量页保留隐藏标准费用的定制。 验证见 `openspec/changes/sync-upstream-v0-2-27/verification.md`。

v0.2.26 已整合：Kimi K3.1、Codex 图片输入声明/提示词、Chat reasoning_content、可选上游响应模型、账号上游错误/代理统计、图片安全风控与协议/重试/内存修复。三方整合保留 Kiro credits 和分组粘性 TTL；图片安全事件只记录安全元数据，工作台提示词与上游回显不得进入异步队列/日志。无新增依赖或 SQL；历史迁移与部署示例不改。验证见 `openspec/changes/sync-upstream-v0-2-26/`。

v0.2.25 已整合：请求头身份变量及错误详情、上游分组名称/备注手动与默认关闭的自动同步、billing include=group、OpenAI 透传错误规则/结构化 400 与 compact 过载重试修复。Kiro 保留专属 credits/用量流程，不展示通用分组同步入口，创建时不发送通用探测开关；共享模型列表抓取不携带用户身份。全部 Fork 定制与生图 NoContentPersistence 保留。仅升级既有 gorilla/websocket 安全版本，无新增迁移，历史 SQL 不改。验证见 `openspec/changes/sync-upstream-v0-2-25/`。

见 `docs/FORK_VS_UPSTREAM.md` §14。原则：**Kiro + XorPay + Access Ban + 提示词审计 + 套餐续期 + Ops + UI 品牌等全部定制保留**。

`upstream/main` 可能领先于 v0.2.35；同步时以 release tag 为基线，不带入 tag 后的 `main` 内容，并逐文件保留 Fork 模块。

---

## 8. 禁止事项

- 不修改 `.env*`、生产密钥与 token（除非用户明确要求）
- 不恢复 VersionBadge「立即更新」
- 不删除 XorPay / Kiro / Access Ban 代码以简化 merge
- 不自动 `git commit` / `git push`（除非用户要求）
- 新增 SQL 须遵循项目迁移约定并注意 CHECK / Access Ban 约束顺序
- 不删除或弱化重置卡期限明细、购买来源幂等、`224`/`225` 回填、旧接口映射和 `manual_reset_credits` 兼容镜像

---

_维护：Fork 差异变更时同步更新 `docs/FORK_VS_UPSTREAM.md` 与本文件。_

## 永久 Token 总量订阅（2026-11-30）

订阅列表按角色展示永久 Token 额度：管理端用量列显示累计原始 Token（永久套餐的 `monthly_usage_tokens`，未返回时显示“—”）/ 基准总额度，进度条和百分比仍按 `token_quota_used / token_quota_total` 计算；用户端订阅卡按剩余基准 Token 展示进度，并排显示实际已用和已扣基准 Token。各模型剩余可用量、实际已用明细默认展开，可独立收起。用户列表接口按本人订阅批量汇总请求模型的原始用量，日志不全不反推历史。
管理端可悬停「已用」数字后的图标查看实际消耗、折算后已用、基准总额度、剩余基准额度和折算后已用比例。点击图标可固定明细，再次点击、点击外部或关闭按钮、按 Esc 均可关闭。
管理端 `/admin/subscriptions` 提供默认关闭的“仅看 Token 计费”筛选；勾选时按订阅记录的 `token_quota_enabled` 字段过滤，并在分页与总数统计前与其他筛选组合。未勾选时不传筛选参数，旧列表行为不变。

购买页的 `tab` 和 `filter` 用于分享当前分类。“增加 Token 额度”定位到 `/purchase?tab=subscription&filter=permanent`。`/subscriptions` 的普通续费按平台分类打开套餐列表，不传 `group`；充值页内续费和旧分组链接仍按分组处理。

购买页永久 Token 套餐以 `token_quota.enabled` 判定，只归入“全部”和“永久有效 · Token 套餐”；平台 Tab（含 Claude 合并分类及 GLM 特例）只匹配非永久套餐，也只按非永久套餐生成。某个平台仅有永久套餐时不显示该平台 Tab，旧分类链接沿用无效筛选回到“全部”的规则；卡片平台徽章与购买逻辑不变。

Token 配置支持从候选列表选择或直接输入准确模型 ID，解决新分组尚未关联账号时无法配置 GLM 等自定义模型的问题；候选缺失不代表上游不支持，保存后仍须关联账号及必要映射。共享 Select 在捕获阶段判断外部点击，避免弹窗拦截冒泡造成下拉不关闭或多个列表叠加；搜索、选中与 Escape 保留原行为。

迁移 `255_weighted_token_subscriptions.sql` 增加按公开请求模型倍率折算的永久额度与幂等发放/退款台账。基准倍率 1，其余倍率表示可用 Token 倍数；再次购买/兑换追加额度，不发重置卡，不按日期过期，不受美元周期额度影响。请求时固定倍率，单笔/批量结算均扣量；耗尽后拒绝后续请求，已放行超额不转为新购买欠额。已有承诺后不能更改计量模式与基准，旧定期订阅保持原行为。详情见 [docs/TOKEN_QUOTA_SUBSCRIPTIONS.md](docs/TOKEN_QUOTA_SUBSCRIPTIONS.md)。

## 站内使用教程（2026-12-01）

文档管理 `/admin/guides` 和用户阅读 `/guides` 使用独立发布快照。保存草稿、下架与并发版本检查应保持隔离。旧 `/custom/:id` 页面仍可访问。迁移和验证口径见 `openspec/changes/add-guide-publishing/`。
教程搜索必须使用已发布快照生成标题和正文摘要。检索交互与阅读定位的验收场景见上文 OpenSpec。

图文教程使用“步骤 / 说明”（或 Steps / Description）两列表格，截图列至少含一张图片；只在教程渲染器清洗后识别布局，不放宽任意 class/style 白名单。管理预览与用户端共用响应式样式。

教程代码块在用户端与管理端预览中提供块内右上角的复制图标（无独立工具栏），复用 `useClipboard` 的剪贴板与兼容回退。仅复制代码文本，保留缩进与换行；成功/失败提示独立于每个代码块，文章切换或预览关闭时清理控件与计时器，不放宽 Markdown 清洗白名单。

教程公开地址使用首次发布时分配的稳定 slug（迁移 `257_guide_readable_links.sql`），旧 UUID 阅读链接保留并规范化。改标题、下架和再次发布不改 slug；只读接口仍只返回发布快照。章节支持自动去重 ID 与受控 `{#custom-id}`，固定标识用小写字母开头且最多80字符，不放宽 HTML 白名单。用户端提供文章/章节链接复制与页面全屏阅读，Esc 优先关闭图片或搜索；保留异步加载定位、浏览器历史和退出后的阅读位置。发布及回退边界见 `docs/FORK_VS_UPSTREAM.md` 的站内教程章节。

## 统一生图聚合分组（2026-12-03）

聚合生图复用现有分组 Key、公开白名单、Images 精确路由和逐模型价卡，不自动改旧分组。原生 Gemini 的 Images 适配必须验证实际输出、按实际尺寸计费，不重放付费创建；旧 `/v1beta` 保持原协议。 配置与撤回见[工作台配置 §3.4](docs/IMAGE_STUDIO_SETUP.md)。

## 工作台画幅预览（2026-12-15）

图片和视频共用 `FrameOptions` 展示本地取景示意。保留原始请求尺寸、Gemini 独立宽高比、视频模型限制与首帧比例锁定，见 `docs/FORK_VS_UPSTREAM.md` §8.8。

## 用户发票资料（2026-12-13）

`/invoice` 与 `/admin/users` 更多菜单通过专用接口访问同一份资料。保留按用户隔离、版本冲突保护、只读登录邮箱、审计正文排除和受限密钥默认拒绝。用户复制七行，管理端仅复制六项开票信息，保留银行账号。迁移与验证见 [发票变更设计](openspec/changes/add-invoice-profiles/design.md)。

## 首次接入、统计与低余额提醒（2026-12-19）

首页只展示邮箱注册实际可得的正余额和公开在售订阅价格。Grok、智谱、ChatGPT-Pro 50x 为展示规范，不写回模型、倍率或历史订单。管理端统计按站点本地日隔离两层缓存；OpenAI 高级调度仅在有可比样本的新请求中追加有限降权。迁移 261 一次性开启全局余额提醒，保留个人开关、验证邮箱与退订。发布和回退见 [设计说明](openspec/changes/improve-first-request/design.md)。

## 模型广场参考价

`model_plaza_pricing` 和渠道 `features_config.model_plaza_modes` 只控制广场。保留后端按权限、模型策略及实际计费倍率折算后再下发的边界，前端不可对美元等值重复乘倍率。展示倍率只做标签、排序、筛选。订阅或未设参考汇率不显示余额折算价。发布与回退见 [模型广场设计](openspec/changes/model-plaza-reference-prices/design.md)。

渠道编辑页的「模型广场展示」支持按当前定价卡全选、多选和批量设置，选中状态只存于表单。批量设置复用逐模型策略，选择「跟随全局」清除对应覆盖，提交渠道表单时才保存。

模型广场采用 B 版模型卡片目录。`model_type` 不等于 `billing_unit`；先分类再裁剪，不能用缺失的本站价格推断模型类型。模型广场的分组展示倍率仅用于文本模型的标签和筛选，图片、视频不继承或展示文字分组倍率；工作台媒体模型目录也不返回该展示标签。媒体原价及 `image_rate_multiplier` / `video_rate_multiplier` 计费配置保持原样。混合视频的 `request_tiers` 仅在本站价可见时返回，按次不乘时长。详见[目录与试算设计](openspec/changes/model-plaza-card-catalog/design.md)。

## 上游管理

`/admin/upstreams` 仅管理采购归属；候选只投影 ID、名称、平台。禁止把归属写入调度、账单或通用账号 DTO。保留管理员权限、版本校验、审计正文排除与 263 的唯一约束。详见 `docs/FORK_VS_UPSTREAM.md`。

上游用量按站点自然日和实际出站名查询，一条命中日志计一次请求，Token 不重复加 TTL 分桶或 Kiro 点数；未识别模型不得丢弃。

明细按上游、账号或实际模型分组；父视角、展开查询和全量合计必须共用过滤条件。禁止将当前页或分块小计算作全部用量。

上游采购价仅通过专用管理员接口维护，与版本和账号关联原子保存。只为管理员确认同单位且确有 Kiro credits 的日志估算，缺点不按 Token 或用户实付倒推。保留定点精度、覆盖原因、审计正文排除、回退和[真实链路验收](openspec/changes/add-upstream-purchase-estimates/verification.md)。

## 2026 个人年度报告

`/annual-report` 为 B 版四段竖向年报，邀请仅在仪表盘展示，不设活动日期，年内查看同样记为已读。相伴天数从注册日算起，独立于活跃天数；首屏和邀请使用站点品牌。保留站点时区、严格超过 72 小时、本人留存用量、公告优先、正式快照和每人每年原子领取的约束。迁移 `267_user_annual_reports.sql`，详见[年报设计](openspec/changes/add-annual-report/design.md)。

## 元旦累计充值活动（2026-12-31）

Fork 的「设置 → 支付 → 累计充值活动」与日常单笔优惠独立保存。`268_recharge_campaigns.sql` 只建版本、总预算、订单批次和抵扣表，不启用、不补历史。只按有本金快照的人民币在线余额单首次验付 `paid_at` 匹配发布版本；履约完成与活动发放同事务，累计净权益补差，不按剩余赠金重发。发布后按版本编辑，开始后起点固定，已发批次保留原分组、比例和有效期。预算不可低于毛发放额，迟到订单受验付版及最新同一期预算共同约束。退款按各笔履约版本重放净本金，暂停不撤销已发权益。

保留 §4.4 不透支、原配额和消费幂等。`applyCampaignCredits` 仅在普通余额足额且普通文字组仍有权限时参与原单笔及批量结算；禁用订阅、永久包及媒体。退款先冻结并校验，涉及已用权益追回时转人工。升级须包含迁移和前后端，回退保留账表和已发抵扣、退款能力。详见[活动设计](openspec/changes/new-year-recharge-gift/design.md)及 `docs/FORK_VS_UPSTREAM.md`。

倒计时按 `server_now` 与开始/截止时间显示；后台可隐藏、修改标签。到点先停旧报价并取新状态，不能依赖浏览器决定发放。

`/usage` 的活动栏可独立隐藏，不能隐藏既有账本。部署须先审批并执行 `269_usage_campaign_decisions.sql`；零抵扣原因与余额结算同事务保存，历史空值不可按当前配置推算。`recharge-campaign/ledger` 只按鉴权用户查询，按北京时间自然日分页。赠金不足或用完由普通余额接续，仍保留 §4.4 和原资格校验。

累计充值活动为通用多期模板。仅管理员可读最近 30 期已发布模板，暂停不切期；自然或手动提前结束后复用须按当前版本另存、重设时间/分组/预算。`/dashboard`、`/keys`、`/usage`、`/subscriptions`、`/purchase`、`/orders`、`/redeem` 按开关、服务端时间窗、支付资格、预算和独立展示位退场，`/usage` 费用拆分仅在进行中显示本期关联结算；历史入口在「我的订单 → 赠金明细」，支付关闭时改在「个人资料」。退场不影响已发批次或退款。详见[设计 §6–7](openspec/changes/new-year-recharge-gift/design.md)。
