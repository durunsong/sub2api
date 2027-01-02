# sub2api Fork 自定义功能清单

当前整合版本为 **v0.2.35**，基于官方
[Wei-Shaw/sub2api](https://github.com/Wei-Shaw/sub2api) **v0.2.35**，并保留本 Fork
的全部定制能力。

## v0.2.35 同步（2027-01-02）

同步批量生图计价、网关兼容、渠道可用率和管理端修复。渠道读取异常时拒绝报价，批量分组选择保留 Antigravity 混合调度及 Kiro 平台隔离。保留 XorPay、Access Ban、余额与充值赠金规则、订阅、年度报告、媒体工作台及品牌定制。详见[同步验证](openspec/changes/sync-upstream-v0-2-35/verification.md)。

## v0.2.34 同步（2026-12-31）

同步网关错误分类、WS 连接与调度、账号模型测试、告警静默及用量导出修复。保留 Kiro 冷却与计费、XorPay、Access Ban、注册风控、永久 Token 明细、订阅重置卡、年度报告及私密工作台。详见[同步验证](openspec/changes/sync-upstream-v0-2-34/verification.md)。

## v0.2.33 同步（2026-12-27）

保留 Kiro 直连、计费与冷却、XorPay、Access Ban、订阅重置卡、工作台及品牌定制。通用网关与 OpenAI 网关的私密拒答仅留元数据；新增 `254_allow_8k_image_usage.sql` 不替换余额结算迁移。详见[同步验证](openspec/changes/sync-upstream-v0-2-33/verification.md)。

## v0.2.32 同步（2026-12-22）

加入 Claude 5.6 模型和推理档位、Composite 无可用账号错误规则、Codex/MiniMax 图片与 Anthropic/OpenAI 协议适配、国产模型目录及兜底价格、OAuth PKCE/会话存储测试，以及账号/余额并发读取和用量分页下界修复。继续保留 Kiro、XorPay、Access Ban、订阅/额度、私密工作台隔离和全部 UI 定制。无数据库迁移。[同步验证](openspec/changes/sync-upstream-v0-2-32/verification.md)

## v0.2.31 同步（2026-12-21）

合入进程级热重载、Gemini Interactions、Nano Banana 3 SVG/分层与 8K 定价、OpenAI API Key 显式启用 `video_read` 中继、SearchApi、风控和网关修复。保留私密工作台内容隔离、永久 Token 计费快照、Kiro 粘性时长和订阅全期用量。新增 `253_group_image_price_8k.sql`，与 `253_redeem_email_active_segments.sql` 按完整文件名并存。[同步验证](openspec/changes/sync-upstream-v0-2-31/verification.md)

## v0.2.30 同步（2026-12-17）

支持默认关闭的 OpenAI OAuth MP4 暂存与 `video_read`、OAuth 模型目录增强、Composite Key 的 CC Switch 客户端选择、Anthropic 非流式断连结算等。保留 Fork 自定义路由、工作台、支付、配额及余额下限；阈值提醒以数据库实际结算为准。无新增迁移。[同步验证](openspec/changes/sync-upstream-v0-2-30/verification.md)

## v0.2.29 同步（2026-12-12）

支持 GPT-6.3 Astra、映射后模型冷却、OpenAI OAuth 账号 5 小时及 7 天自动重置条件独立选择。自定义中转 API Key 可显式忽略上游 `default` 档位降级，默认关闭。保留 Fork 的 Vertex 地区选择、Kiro、XorPay、访问封禁、永久 Token、重置卡、余额下限、双工作台及教程。无新增迁移。[同步验证](openspec/changes/sync-upstream-v0-2-29/verification.md)

## v0.2.28 同步（2026-12-07）

合入跨平台 Composite 账号池、独立 Ollama Cloud 平台、Codex zstd 与可选上游 gzip、Gemini Responses 会话/搜索、GPT Image 2.6 统一图片与遮罩、Simple 分组隔离、WS 队列/续链、CC Switch HTTP/WS、代理搜索及迟到支付恢复等能力。保留 Kiro、XorPay、Access Ban、余额不透支、全期额度/永久重置卡/永久 Token、双工作台、分组批量排序、教程和品牌定制。Kiro 继续走专用协议及 credits，Gemini 私密请求禁止读写共享会话缓存，余额提醒使用实扣金额。

目标 `aa5d53fe81509314f371d53e3b3aa6495ac88b00`，239 commits / 461 路径；6 份部署/环境示例保持 Fork 现状。新迁移只在隔离测试数据库验证，未执行生产迁移或部署。[同步验证](openspec/changes/sync-upstream-v0-2-28/verification.md)

## v0.2.27 同步（2026-12-02）

合入按账号配置的内容审核、Codex 模型目录 ETag 与隐藏自动模式、网关退避提示、WS 回放内存限制、用量导出和 Gemini 计价更新。私密工作台请求沿用同步审核并隔离共享缓存。用户用量页保留隐藏标准费用的定制。 [同步验证](openspec/changes/sync-upstream-v0-2-27/verification.md)

## v0.2.26 同步（2026-11-29）

整合 Kimi K3.1、Codex 图片输入模型声明和基础提示词、可选 Chat reasoning_content 与上游响应模型展示、账号上游错误和代理统计、图片安全事件，以及协议转换、限流切号、粘性并发、工具流、内存和提示框修复。目标 `9494105c7e350937a61bd78b3f913a5a10867f58`；152 commits / 201 路径，整合 199 个源码路径，两份部署示例保持 Fork 现状。无新增依赖或 SQL。

保留所有既有定制，尤其余额不透支、全期订阅额度/永久重置卡、XorPay 微信、图片/视频工作台。Kiro credits 与错误统计并存，粘性 CAS 保留分组 TTL；图片安全事件仅保留隐私请求的安全元数据，Antigravity 配额日志不保存工作台正文。验证见 [同步记录](openspec/changes/sync-upstream-v0-2-26/verification.md)。

## v0.2.25 同步（2026-11-24）

请求头身份变量及错误详情、上游分组名称/备注手动与默认关闭的自动同步、billing include=group、OpenAI 透传错误规则/结构化 400 与 compact 过载重试修复。三方整合 15 commits / 91 路径，目标 `348997267d756eab5729bb6b78a275a15d18796a`；官方 VERSION 仍为 0.2.24，Fork 按发布标签为 0.2.25。仅升级既有 gorilla/websocket 安全版本，无新增迁移，历史 SQL 保持不变。

保留 Kiro、XorPay、Access Ban、全期订阅额度/永久卡/重置历史、邮件券近期活跃受众、批量兑换、品牌及生图工作台。Kiro 不展示通用分组同步入口、不发送通用探测开关；模型同步不携带入站用户身份。验证见 [同步记录](openspec/changes/sync-upstream-v0-2-25/verification.md)。

## v0.2.24 同步（2026-11-20）

请求重复字段与模型白名单绕过修复、Exa 搜索及来源、Claude 压缩 5m TTL/窗口费用估算、模型 ID 复制、手动刷新风险提示，以及协议、调度、用量和 OAuth 轮换修复。基于 Fork `67bcc8889` 三方整合官方 110 commits / 190 路径，目标 `5c2982a81b46e2142d0143d2f83c1ce9c4da1d24`；官方 VERSION 仍为 0.2.23，Fork 按发布标签为 0.2.24。无新增依赖或迁移，历史 SQL 不变。

保留 Kiro、XorPay、Access Ban、全期订阅额度/永久卡/重置历史、邮件券、品牌及生图工作台。公共与生图内部网关共同拒绝重复字段，生图继续不持久化内容；Kiro 会话与 credits 和新缓存/缓冲输出并存。验证见 [同步记录](openspec/changes/sync-upstream-v0-2-24/verification.md)。

## v0.2.23 同步（2026-11-18）

GPT-6.2 Sol/Astra 模型与套餐档位、渠道 Ultra Fast 倍率、缓存写入与读取分桶，以及 OpenAI 首段输出前的空闲切换预算。合并基于已有生图工作台的 Fork 提交 `39d34433c`。覆盖与验证记录见 [同步记录](openspec/changes/sync-upstream-v0-2-23/verification.md)。

## v0.2.22 同步（2026-11-17）

Ultra Fast 分组策略、Vertex us/eu 多区域与 Gemini Carbon、透传模型白名单、按用户合并扣费、调度快照与 JSON 热路径优化，以及协议、配额、退款和统计修复。官方目标 `b0fa9f3e6eeab1968a53e1289b69daa4bb40ca2b`，187 commits / 340 路径 / +20,708/-1,652；官方 VERSION 为 0.2.21，Fork 设为 0.2.22。保留全部定制，新增两份 251 SQL 与订阅重置历史 251 并存；历史 SQL 不改，不执行迁移。验证见 `openspec/changes/sync-upstream-v0-2-22/`。

- Kiro credits/代理/粘性、缓存 TTL、XorPay/封禁、全期额度/重置历史、永久卡、邮件券及近期 UI 定制保持。
- Go 构建声明同步到 1.27.4；部署配置不覆盖，不提交或推送。

## v0.2.21 同步（2026-11-11）

Claude Fable/Mythos 5.2、OpenAI 30m/12h 缓存写入计费、自适应请求体内存预算、账号/API Key 页面性能、EasyPay 退款成功码及认证/协议/调度修复。官方目标 10ba8f9b4dc2e6023d4a9879ab77b21841babd10，82 commits / 200 files / +6,699 / -541；官方 VERSION 仍为 0.2.20，Fork 设为 0.2.21。同步 199 个非部署配置路径（含版本），保留全部定制和初始 3 个未提交兑换文件；新增两个 SQL 仅交付、不执行，315 份历史 SQL 不变。验证见 openspec/changes/sync-upstream-v0-2-21/。

- Kiro credits 与缓存 TTL 落库/计费并存；XorPay、永久重置卡、访问封禁、余额券群发、批量兑换、客服二维码和用户端品牌保持。
- 补齐目标版本遗漏的 WS v2、Messages/Chat 兼容转换缓存 TTL 传递，共用上游严格校验，保证逐轮扣费与账号统计使用相同 30m/12h 分档；异常或缺失明细仍回退通用价，Kiro credits 不受影响。
- 新迁移只交付源码，部署前备份并验证；源码整合阶段未执行迁移、部署、提交或推送。后续用户授权的审查与推送准备见 `openspec/changes/sync-upstream-v0-2-21/verification.md`。

## v0.2.20 同步（2026-11-07）

管理 MCP/OAuth、管理员密钥权限扩展、精确邮箱黑名单、图片尺寸分流与 GPT Image 2.6、资源预算/JSON 热路径优化及协议兼容修复。官方目标 `dab829a4e9b7d1cc307189aea8b0319eb29e29d0`，112 commits / 459 files / +29,482 / -1,457；官方 VERSION 仍为 0.2.19，Fork 设为 0.2.20。保留全部 Fork 定制及同期批量兑换码功能；新增 `249_mcp_oauth.sql` 仅交付、不执行，历史 SQL 与部署配置不变。验证见 `openspec/changes/sync-upstream-v0-2-20/`。

- MCP 接入现有封禁，邮箱规则并存；保留 Kiro 会话/计费缓存和受限密钥校验。最近的客服二维码、订阅倒计时与用户端批量兑换码一并保留。
- MCP 默认关闭，需部署负责人显式配置公开地址并执行迁移；本次仅更新源码。

## v0.2.19 同步（2026-10-28）

v0.2.19：管理员 API Key 细粒度授权与 IP 白名单、OpenAI/Composite 按图片张数计费、GPT-6.1 Terra、Gemini 同账号重试与模型列表修复、Grok 模型目录诊断及图片/计费安全修复。新增迁移 `247_scoped_admin_api_keys.sql`、`248_group_image_count_billing.sql`，仅交付文件不执行真实迁移。保留 Kiro、XorPay、Access Ban、订阅重置卡、余额券群发、Claude 品牌和 UI 定制。

## v0.2.18 同步（2026-10-23）

v0.2.18：Vertex service_account 配额、Gemini/Antigravity 生图门禁、流式断连计费与错误收尾、Codex 过载恢复和身份收敛、调度快照/模型映射优化、Grok Fast 定价及图片/工具兼容修复。目标 `ac1b8f1271be0d674fa6f074403c1410f30a3a81`，45 commits / 114 files / +7,482 / -566。官方 VERSION 仍为 0.2.17，Fork 设为 0.2.18；Go 1.27.3、DOMPurify 3.4.17、follow-redirects 1.16.1 随上游升级。新增 `246_enable_gemini_image_generation_groups.sql` 与 Fork 246 邮件迁移并存，历史 SQL 不改、不执行迁移。保留全部 Fork 定制，含 nianzs Kiro 增量、零余额群发和 PR #8139；Kiro Responses credits 继续在新流式收尾中累计。验证见 `openspec/changes/sync-upstream-v0-2-18/`。

## 必须保留的模块

| 模块 | 保留要求 |
|------|----------|
| Kiro 平台 | OAuth、调度、配额、模型映射、缓存模拟和 Web Search 链路完整保留 |
| 用户侧平台展示 | Kiro 在用户端统一显示为 Claude，管理端仍保留真实平台信息 |
| XorPay | 支付创建、查询、回调、退款及前端支付宝展示完整保留 |
| Grok/Kiro 配额 | 账号配额刷新、价格与用量口径不可回退 |
| Access Ban | 全局 IP/访问规则、管理端页面和网关中间件不可回退 |
| 提示词安全审计 | 独立扫描引擎、策略、事件、管理控制台及迁移必须保留 |
| Fork UI | 首页、品牌、VersionBadge、支付体验和管理端定制必须保留 |
| Ops | 管理端筛选删除错误日志能力必须保留 |
| 套餐续期 | 过期套餐直接重开；有效期内再分配/再购买发卡且不改到期时间 |
| 订阅重置卡 | 有效固定期限支付、兑换或管理员分配重复获得时改发按 `validity_days` 快照的永久卡；消费时放弃余期、清零日周月 USD/token 并从点击时重开；订阅退款作废未消费来源卡与 REFUNDED 同事务；旧计数仅作兼容镜像 |
| 订阅可用额度筛选 | 管理端默认使用 `active_available` 组合筛选，仅显示生效且当前日/周/月额度均未耗尽的订阅，无限额订阅保留 |

## feature/subscription-reset-cards（2026-08-16）

- 新增迁移 `224`/`225`：建立 `user_subscription_reset_cards` 永久明细；将历史 `manual_reset_credits` 按 `group.default_validity_days` 回填为可重放的期限卡，保留旧计数不变。
- 有效固定期限的支付购买和正数订阅兑换重复购买不再顺延，按本次 `validity_days` 快照幂等发卡；过期购买仍从购买时直接重开，不发卡。
- 消费指定期限卡时放弃原剩余时间，清零日/周/月 USD 与 token、重置三个窗口，并从点击时开始新期限；旧 `reset-daily` 兼容映射为 1 天卡。
- 用户 `/subscriptions` 按期限返回并展示卡数量和“永久有效”；`manual_reset_credits` 保留为发卡加一、消费减一的兼容镜像，不承载期限事实。
- 高危同步范围：`subscription_service.go`、`user_subscription{,_port}.go`、`user_subscription_repo.go`、`payment_fulfillment.go`、`redeem_service.go`、订阅 handler/routes/DTO、迁移 `224`/`225`、`SubscriptionsView.vue`、订阅 API/types/i18n。

## v0.2.17 整合内容

- Gemini 4 Argon、思考档位/摘要透传、OpenAI API Key 搜索模拟、GPT-5.5 订阅退役处理、Responses created_at、协议与模型目录修复、EasyPay 上游确认、Stripe 快照恢复和退款 pending 保留扣减。目标 `060d0160417782cd962a0c7f460f6cd4565d4916`，48 commits / 153 files / +7,035 / -808。官方 VERSION 仍为 0.2.16，Fork 设为 0.2.17。无新增迁移或依赖，历史 SQL 不变；部署示例不改。保留全部 Fork 定制，包括代理故障拒绝直连、邮件样式及未活跃用户余额券群发。搜索保留 Kiro 缓存计量和 Anthropic OAuth 原生边界；退款 pending 审计保存来源卡，成功终结事务中作废，失败保留。验证见 `openspec/changes/sync-upstream-v0-2-17/`。
- `gateway.min_output_tokens` 新配置默认 128、最低 16，部署示例保持 Fork 原样。GPT-5.5 只限制不再支持该模型的 ChatGPT 订阅账号，API Key 上游不受此退役规则影响。
- 退款 pending 审计新格式不可由旧程序安全处理，降级前须结清这些退款；本任务不进行生产退款或部署。

## v0.2.16 整合内容

- v0.2.16：Claude Haiku 5.5、Gemini 显式上下文缓存、Vertex API Key / 模型同步、AI Studio `AQ.` Key、临时不可调度作用范围、分组多语言和运维账号列，以及 Responses 回退、图像限流、401 规则和支付倒计时等修复。目标 `01842576b3d5c1e2545b5a99ad555d36e28ed306`，79 commits / 213 files / +13,886 / -727。官方 VERSION 文件仍为 0.2.15，Fork 设为 0.2.16。新增 `242_group_i18n.sql` 与既有 `242_drop_platform_check_constraints.sql` 并存，并新增 `243`/`244`/`245`；历史 SQL 不变。Kiro 字段索引保留在分组 `i18n` 之后，缓存存储费继续使用冻结 `pricingAt`。验证见 `openspec/changes/sync-upstream-v0-2-16/`。

## v0.2.15 整合内容

- v0.2.15：统一平台目录、Command Code/Cline、多协议模型路由与发现、Anthropic 缓存/签名、Responses 工具历史、WS 每轮分组计费与图像用量、监控 TPS 和前端生命周期修复。目标 f2669c8cf62555cd92389b3f55920e9e6e7c6ff2，146 commits / 278 files / +19,277 / -1,241。Kiro 登记到共享目录，保留 XorPay、Access Ban、审计、永久重置卡、Ops、品牌和支付定制。新增 242 迁移仅交付，历史 SQL 不变；Go 1.27.2 与已有依赖安全升级同步到构建配置。验证见 openspec/changes/sync-upstream-v0-2-15/。

## v0.2.12–v0.2.14 整合内容

- v0.2.12–v0.2.14：TypeSafe Jev System One 原生平台、充值赠金/折扣阶梯、账号优先级快捷调整、API Key 分组排序；验证码原子限次/密码重置单次消费、Antigravity 错误脱敏、匿名订单限流、API Key 删除后的用量结算、EasyPay 回调防伪、新装管理员校验与 Codex 模型发现修复。目标 commit `0363b8cdba8cec3e2ba4b2dbd49c4481143fa55d`，47 commits / 176 files / +6,801 / -475；合入 168 个非部署路径，8 个部署路径保持原样。新增两个 `241` SQL，平台约束同时保留 Kiro 与 TypeSafe；301 个历史 SQL 不变。前端 Axios/Vue/source-map-js 跟随上游安全升级；全部 Fork 定制保留。验证见 `openspec/changes/sync-upstream-v0-2-14/`。
- 充值页保留人民币符号、最高 1000 的快捷选项及原有布局；新优惠同时显示实付与到账 USD，订阅发卡/退款逻辑不变。TypeSafe 原生入口继承 Access Ban 与提示词审计。
- 密码重置旧链接需要重新申请；全新自动安装不再使用固定管理员邮箱且检查密码长度。未启动服务、执行迁移、支付或部署。

## v0.2.11 整合内容

- 余额在途请求预留、API Key 创建数量/频率限制、Claude 原生额度重置操作、GPT-6.1 Sol、Astra Ultrafast、Codex 远程模型目录/订阅档位识别，以及 Claude Code only 分组兼容入口降级修复。目标 commit `96f4c115c9749078f90cbf210a01d39baf3f53b6`，23 commits / 90 files / +5,146 / -296；官方 VERSION 仍为 0.2.10，Fork 设为 0.2.11。合入 89 个非部署路径，部署示例保持原样；无新增迁移/依赖。保留全部 Fork 定制；原生 Claude 重置与订阅永久重置卡独立。验证见 `openspec/changes/sync-upstream-v0-2-11/`。
- 新默认：余额预留启用、TTL 900 秒、未传输出上限时估算 8192 token；API Key 未删除数量上限 200、每小时创建 60 次。保留 Kiro credits、订阅 token 口径、历史模型兜底价格与 Wire 注入。未执行真实供应商重置、支付、数据库迁移或部署。

## v0.2.10 整合内容

- Sonnet 5.5 多协议支持、Claude 原生重置额度查询、风控用户白名单、仪表盘费用趋势，以及流式用量、聚合 WS 路由、工具重写、模型白名单映射和 Antigravity 保活修复。目标 commit `2f3fed2fdb0787141294cec81487a5df30426f7f`，33 commits / 118 files / +3,759 / -332；官方 VERSION 仍为 0.2.9，Fork 设为 0.2.10。无新增迁移/依赖。保留全部 Fork 定制、默认今天的仪表盘日期、Kiro credits 与历史模型兜底价格；Claude 原生额度查询与订阅重置卡独立。验证见 `openspec/changes/sync-upstream-v0-2-10/`。

## v0.2.9 整合内容

- v0.2.9：模型白名单任意位置通配符、协议转换/推理/工具参数恢复、客户端断开 499、账号长上下文成本开关、渠道图片价格继承、Free Fast 零成本日志，以及 OpenAI 配额重置/WS、Antigravity、模型广场视频倍率和 CC Switch 修复。目标 commit `4c00df2e0183e2c70b7fa8ba45914205e36aad0c`，70 commits / 117 files / +3,133 / -378；官方 VERSION 仍为 0.2.8，Fork 设为 0.2.9。无新增迁移/依赖；三个部署配置未同步。保留全部定制及冻结 pricingAt、请求 context、单次推理倍率和 DeepSeek 峰谷计价。验证见 `openspec/changes/sync-upstream-v0-2-9/`。
- 三方合并 114 个非部署路径；账号成本冲突保留 Fork context、冻结 pricingAt、RequestCount 和 DeepSeek 回归，同时接入上游账号长上下文开关。订阅重置卡、Kiro credits、封禁、XorPay 与全部 UI 定制保留；不执行数据库迁移或部署。

## v0.2.8 整合内容

- 官方 `v0.2.8`：OpenCode Go 用量窗口与账号管理、Claude Code 版本同步、推理强度倍率计费、月度备份归档/保留、线下提现幂等、Codex 推荐/积分、内容审核 TypeSafe 引擎、GPT-6 Sol/Luna 与 Claude Opus 5.5、图片余额与多协议兼容，以及大量网关、调度、代理、前端竞态修复。目标 commit `fd80b08c90b55edcad5b00171b53f08721d30da1`，相对 v0.2.7 为 473 个文件、+28,638/-2,096；新增迁移 `238b`、`239`、`240`。
- 三方合并保留 Kiro、XorPay、Access Ban、提示词审计、订阅重置卡、批量删用户、Ops、VersionBadge、GLM 与 UI/支付定制；配额 CHECK 继续同时包含 Kiro、MiniMax、OpenCode Go。插件账号目录继续拒绝 disabled/error 账号凭据，仍允许 active 但暂停调度的账号。
- 详细设计、任务与验证记录见 `openspec/changes/sync-upstream-v0-2-8/`。

## v0.2.7 整合内容

- v0.2.7：Seedance Ark 原生视频任务、插件宿主 KV/账号目录与只读状态桥、兑换记录分页，以及 Antigravity/Gemini/DeepSeek/Anthropic、国产配额 403 暂停、OAuth 刷新、用量汇总和支付/交互修复。精确增量 71 commits / 131 files / +7,283 / -446，目标 commit `aea725f2ea644d5592d0bbb1d63b607efa7e200a`；官方 VERSION 为 0.2.5，本 Fork 设为 0.2.7。298 个历史 SQL 不变，无新增迁移。保留全部 Fork 定制；新 Seedance 根路由继续经过 Access Ban；插件账号目录在 Wire provider 中接线，支持重新生成。插件身份解析拒绝非 active 账号，避免禁用后通过旧账号 ID 获取凭据。严格从 v0.2.5 同步，不恢复官方 v0.2.7 已不包含的 Codex 票据模块。验证见 `openspec/changes/sync-upstream-v0-2-7/`。
- 充值非法输入恢复最近合法金额，同时保留人民币、快捷金额与上限；配额拒绝负数而不误存为无限额。
- Kiro/XorPay/Access Ban/登录失败封禁/提示词审计/订阅重置卡/active_available/Ops/VersionBadge/GLM/支付/UI 定制保留。

## v0.2.5 整合内容

- 新增 OpenCode Zen/GO：账号、分组、Composite、多协议调度/模型/计价与监控；共享平台同时保留 Kiro。
- 新增原生 Codex Images、API Key 服务商筛选及批量编辑、订阅批量操作、站点计费模式、注册确认密码、模型详情查询；批量编辑分组继续支持 Claude 搜索并保留内部 Kiro 值。
- 用户批量删除复用 Fork 批量接口及跳过管理员规则，增加确认目标快照、提交锁和失败/跳过选择保留。订阅延期使用事务锁，保留月窗口对齐、重置卡明细与重复获得发卡口径。
- 合入 OpenAI WS/配额窗口、Antigravity token 缓存隔离、DeepSeek 模型与定价、Ollama 限流重置、代理凭据清空、监控刷新等修复；认证临时失败返回真实状态并保留登录，仅明确刷新 401 清除会话。
- 新增两个 `238` SQL，OpenCode 平台约束保留 Kiro；无限额清理仅删除三档限额全 NULL 的历史行。296 个既有 SQL 字节不变。不执行真实迁移，上线前备份与数据库验证另行进行。
- v0.2.5：OpenCode Zen/GO、多协议原生 Codex Images、API Key 服务商筛选与批量编辑、订阅批量操作、站点计费模式、注册确认密码及模型查询，并合入配额、认证、订阅并发、Antigravity/OpenAI/Grok/监控等修复。精确增量 197 commits / 447 files / +23,038 / -1,538，目标 commit `86f93c28ee34cc74b629dafb748bd5ac5ca8c5ea`；官方 VERSION 为 0.2.4，本 Fork 设为 0.2.5。新增两个 `238` 迁移，平台 CHECK 同时保留 Kiro 与 OpenCode，296 个历史 SQL 不变。批量删用户复用 Fork 接口；延期行锁保留月窗口对齐，固定期限重复分配仍发重置卡。全部定制保留；六个部署配置路径未同步，不执行真实迁移或部署。实施与验证见 `openspec/changes/sync-upstream-v0-2-5/`。
- Kiro/XorPay/Access Ban/登录失败封禁/提示词审计/订阅重置卡/active_available/Ops/VersionBadge/GLM/支付/UI 定制保留。

## v0.2.4 整合内容

- 新增 MiniMax：账号/分组/Composite 多协议路由、配额与阈值停调、监控、模型目录和计价；共享目录与调度同时保留 Kiro。
- 新增 Grok 媒体资格控制、OpenAI 周费用估算与 Image 2.5 支持、监控用户排行显示开关，以及自定义页面链接按钮拖动。
- 支付帮助支持经过清理的 Markdown；保留 XorPay、GLM 套餐筛选、隐藏倍率与付款/到账金额分离。
- 合入代理备用关系有向化/多主共享、反复到期切换、部分更新不清空字段、日期校验；修复流式取消/WS 断开、HTTP/2 PING 保活、Redis nil context、渠道跨实例缓存失效和 Ops 日志保留。
- 新增 `237_add_minimax_platform.sql`，配额与 Composite 路由 CHECK 同时含 `kiro` 和 `minimax`，295 个历史 SQL 原文不变；不执行真实迁移或部署。
- 官方范围 `8fa67d477d6651a744754392a8982ea589c26ae6..5de5e2bed035d43591a2e10e51f420ef6a84eb98`：70 commits / 266 files / +5,696 / -726；tag object `d681d0798064ee0ffff376d19687d12f09fe600f`。官方 VERSION 为 0.2.3，本 Fork 设为 0.2.4。
- 25 个文本冲突逐块处理；保留确认弹窗、Kiro 管理端真实名称/用户端 Claude 别名，以及监控页请求取消与过期响应保护。全套支付/重置卡/访问封禁/提示词审计/Ops/UI 定制继续保留。
- `.env*` 与四个部署 compose 文件受保护，本次不读不写。日志保留采用应用默认 30 天，可在后台运行时日志设置修改；Apple 可选网络子网支持已合入脚本和文档，但不自动迁移现有网络。
- 插件安装器合并双方 Windows 句柄修复：ZIP 只关闭一次且检查错误，关闭失败保留清理逻辑；安装、重复上传和数据库原件恢复共用该路径。
- 验证记录：`openspec/changes/sync-upstream-v0-2-4/verification.md`。

## v0.2.3 整合内容

- Ollama Cloud DeepSeek 在 Chat Completions、Responses 和 Messages 出站统一限制输出 token，按实际协议目标 URL 与映射后的模型判断，保留账号自定义上限和禁用配置。
- Ollama Cloud Anthropic 兼容端点自动使用 Bearer，覆盖普通转发、透传、count_tokens、账号测试和模型探测；非 Ollama 上游保持原鉴权行为。
- 账号测试实时模型目录补齐缺失的显示名和类型，不改变共享目录缓存与空列表语义。
- 新增 `236_group_model_allowlist_repair.sql`：修复旧列重命名遗漏，两列并存时仅回填空新列，缺列则补建，保留已有非空白名单。294 个历史 SQL 原文不变；未执行真实迁移或部署。
- 官方范围 `5485f368b29d05adb95a00f71801c7c23d8f48af..8fa67d477d6651a744754392a8982ea589c26ae6`：9 commits / 22 files / +1,517 / -24；tag object `fe2b5c04b1c9503fba7e01a099b206f14867cfc1`。官方 VERSION 仍为 0.2.2，本 Fork 设为 0.2.3。
- 4 个代码重叠文件中的 Kiro provider/直连分流/credits/账号心跳差异完整保留；Kiro、XorPay、Access Ban、登录失败自动封禁、提示词审计、订阅重置卡及提示、可用额度筛选、Ops、Claude 别名、GLM 套餐、UI/支付等其余定制代码逐字节不变。无前端和依赖变更。
- 验证记录：`openspec/changes/sync-upstream-v0-2-3/verification.md`。

## v0.2.2 整合内容

- 分组模型白名单同时约束模型列表与请求准入；支持简易模式的基础分组和账号绑定、推理强度映射为拒绝。
- Codex 固定账号模型发现扩展到标准模型接口，修复目录编辑状态、混合账号默认模型、模型路由与别名；补齐 Astra Ultra/Pro、图像能力、专用 instructions 和工具约束兼容。
- 修复 WebSocket 配额/会话隔离/终态处理、工具调用最终参数、Claude CLI 最低版本与 thinking beta、Grok 媒体资格、Gemini/GLM 定价及 DeepSeek 峰谷成本。
- 公共兑换失败窗口调整为固定十分钟、30 次失败；支付和管理员发货使用独立受信任入口，不受公共失败计数影响。余额发货验证兑换码归属、金额与状态，保留订阅支付/兑换的 PurchaseSource 重置卡幂等。
- 备份与迁移共用 advisory lock；前端新增账号月/年到期预设、订阅到用量链接、完整 API Key 筛选及 i18n 构建门禁。
- 新增 `235_group_model_allowlist.sql`，将 `models_list_config` 原值保留并更名为 `model_allowlist`。**上线前审核已启用的模型配置：旧配置将限制实际请求；迁移后不能直接回退旧二进制。** 本次未执行迁移或部署。
- 精确范围 `578785ee7fb35030b094b69624efe25670a36f5f..5485f368b29d05adb95a00f71801c7c23d8f48af`：102 commits / 261 files / +13,430 / -2,005；tag object `86495464d82f78da55792db6aa5568ee1302716a`。官方 VERSION 仍为 0.2.1，本 Fork 设为 0.2.2。
- 逐文件三方合并保留 Kiro/XorPay/Access Ban、登录失败自动封禁、提示词审计、订阅重置卡/提示/可用额度筛选、Ops、Claude 别名、GLM 套餐及 UI/支付定制。账号成本保留已有冻结计价时刻和单次 max 倍率；旧测试按新模型白名单字段和 Fork 注入签名适配。
- 实施与验证记录：`openspec/changes/sync-upstream-v0-2-2/`。

## v0.2.1 整合内容

- Codex 模型目录可指定固定账号及调度回退；支持 GPT-6 Astra、ultrafast、none 推理映射源和同步模型能力保留。
- 账号精简列表减少响应体；账户可配置上游请求 ID 响应头，用量表保存与展示该值；OpenAI 图片结果可选将 URL 下载回填为 Base64，并拒绝私网目的地。
- 定价 fallback/override 文件按内容哈希热重载；支持 Claude CLI 版本覆盖、Fable 5.1 max 推理默认 3 倍及渠道自定义倍率。
- 修复 WS 加密续聊与复制开销、失败请求会话槽释放、映射模型及渠道限制调度、Ops 代理归因和零值指标、Alipay 待支付订单主动补偿。
- 新增 `232_add_usage_log_upstream_request_id.sql`、`233_add_usage_log_upstream_request_id_index_notx.sql`、`234_channel_max_reasoning_effort_multiplier.sql`、`234_group_codex_models_manifest_config.sql`；本次仅纳入文件，未执行生产迁移。
- 精确范围 `aa236488351eb71e120fc2b6fb32e36b0374c918..578785ee7fb35030b094b69624efe25670a36f5f`，82 commits / 297 files / +12,622 / -1,033；tag object `adc26f68f687685e847bfb997559f48e79cac475`。官方 tag 内 VERSION 为 0.2.0，本 Fork 按 release tag 设为 0.2.1。
- 保留全部既有定制及 `e316f5189` 的登录失败自动封禁/重置卡提示。87 个重叠文件逐项合并；精简账号 DTO 继续返回 Kiro 六个状态字段，用量 SQL 同时保存 Kiro credits 和上游 ID，账号统计保留冻结计价时刻并避免重复乘 max 倍率。
- Kiro Messages 直连和 Responses/Chat 桥接补齐真实上游响应头快照，保留客户端生成 ID 的原有行为；合成多步搜索流的上游 ID 保持 NULL。

## v0.2.0 整合内容

- 分组新增 `force_openai_fast` / `free_openai_fast`：HTTP、Messages 和 WebSocket 可强制 priority，免费 Fast 只将用户费用按 Standard 计价，账户成本仍记录实际档位。
- reasoning effort 映射支持 global、exact model 和 model prefix，并可配置超过 ceiling 时降级或拒绝；Kimi 支持原生 OpenAI Responses，模型目录和 Antigravity 映射加入 Claude Fable 5.1。
- 修复无 call ID 的合法自动化启动、OpenAI API Key 对话缓存身份、scheduler passthrough 快照、WS terminal event 前关闭、模型冷却覆盖 404 `model_not_found` 和 Anthropic fallback beta 字段透传。
- 渠道定价新增可空 `cache_write_1h_price`；新增 `232_channel_cache_write_1h_pricing.sql`、`232_group_force_openai_fast.sql`、`232_group_reasoning_effort_over_limit.sql`、`233_group_free_openai_fast.sql`。
- 精确同步范围为 `2ac784c51a5d0925b324efef2ba6b3446c364781..aa236488351eb71e120fc2b6fb32e36b0374c918`，共 60 个提交、148 个文件、4,926 行新增和 543 行删除；v0.2.0 tag object 为 `dd07c4d8d484878e617c945cc8bacc304a5a6560`。官方 tag 内 VERSION 仍为 `0.1.185`，本 Fork 按 release tag 设为 `0.2.0`。
- 54 个重叠文件按三方逐 hunk 合并；Kiro、XorPay、Access Ban、Kiro→Claude、提示词审计、订阅重置卡、订阅可用额度筛选、Ops、VersionBadge、GLM 套餐、支付体验和 UI 品牌全部保留。

## v0.1.185 整合内容

- 价格目录新增 `pricing.override_file` JSON 补丁覆盖，长上下文阶梯计价改由价格目录驱动，Codex 快速模型展示 priority service tier。
- 账号统计成本统一应用模型定价策略与 DeepSeek 峰谷价格；数据库启动瞬时错误最多重试八次，OpenAI WebSocket 池自动回收过期空闲连接。
- 修复 API Key 请求错误合成 instructions、Codex 持续禁用账号进入模型目录、已知图像输入能力丢失、ctx_pool 容量降载错误码和 delegation bootstrap 缺少 call id。
- 无新增数据库迁移。官方 tag peeled commit 为 `2ac784c51a5d0925b324efef2ba6b3446c364781`，tag 内 `backend/cmd/server/VERSION` 为 `0.1.184`，本 Fork 按 release tag 设为 `0.1.185`；Kiro、XorPay、Access Ban、Kiro→Claude、提示词审计、订阅重置卡、订阅可用额度筛选、Ops、VersionBadge、GLM 套餐、支付体验和 UI 品牌全部保留。

## v0.1.184 整合内容

- 合入 Codex 路由模型目录、实际路由能力同步与精确账号模型别名；管理员可限制用户访问的公共分组。
- 用量记录新增原生 compaction 和映射前推理强度；新增智谱团队 GLM Coding Plan 用量查询，以及国产三家平台账号挂载 Ollama Cloud 用量窗口。
- 合入 OpenAI 多渠道 service tier、配额原子重置、图像工具冷却、可配置 TTFT、WebSocket 隔离/大请求转发，以及 Anthropic/Grok/支付/SMTP/计费等集中修复。
- 新增迁移 `231_add_usage_log_native_compaction_v2.sql`、`231_add_usage_log_requested_reasoning_effort.sql`、`231_user_restrict_public_groups.sql`。官方 tag 内 `backend/cmd/server/VERSION` 仍为 `0.1.183`，本 Fork 按 release tag 设为 `0.1.184`；Kiro、XorPay、Access Ban、Kiro→Claude、提示词审计、订阅重置卡、Ops、VersionBadge、GLM 套餐、支付体验和 UI 品牌全部保留。

## v0.1.183 整合内容

- 合入 OpenAI OAuth 5 小时/7 天配额耗尽 429 的按重置时间暂停；普通瞬时 429 继续重试。
- 合入 Codex `session-id` 粘性会话、容量溢出时保留持久绑定，以及 Responses custom tool/tool search 恢复后的类型化 item ID。
- 合入 Kimi 并发 403 临时冷却与故障转移、Antigravity 兼容模式 64000 token 上限、频道监控 V2 Composite 平台聚合 SQL 修复。
- 邮箱换绑增加别名占用检测和事务级并发保护；无新增数据库迁移。官方 tag 内 `backend/cmd/server/VERSION` 为 `0.1.182`，本 Fork 按 release tag 设为 `0.1.183`；Kiro、XorPay、Access Ban、Kiro→Claude、提示词审计、订阅重置卡、Ops、VersionBadge、GLM 套餐、支付体验和 UI 品牌全部保留。

## v0.1.182 整合内容

- 合入 OpenAI Responses Lite 在 OAuth、API Key、HTTP 与 WebSocket 下的统一处理：固定并行工具调用模式，并保留数值精度。
- 合入 OAuth 图片生成原样保留用户提示词、OpenCode Go 用量重置时长解析、Anthropic 缓存创建明细去重计费。
- 合入 Antigravity Sonnet 4.5 兼容路由修正（显式 4.5 仍透传）、Composite Kimi Code K3 模型标识路由。
- 合入渠道监控 V2 将 Composite 分组错误归属到真实账号平台，以及余额充值完成后及时刷新用户余额。
- 无新增数据库迁移。官方 tag 内 `backend/cmd/server/VERSION` 仍为 `0.1.181`，本 Fork 按 release tag 设为 `0.1.182`；Kiro、XorPay、Access Ban、Kiro→Claude、提示词审计、订阅重置卡、Ops、VersionBadge、GLM 套餐、支付体验和 UI 品牌全部保留。

## v0.1.181 整合内容

- Gemini 工具 schema 会递归移除不支持的 `deprecated`，将标量 enum 规范化为字符串，并丢弃含非标量值的 enum。
- OpenAI Responses Lite 在工具搬入 `additional_tools` 后继续保留 `parallel_tool_calls=false`；Responses 拒绝字段重试会一次清理同类 input item 的无效 `status`，避免耗尽重试预算。
- Grok OAuth、模型探测和计费探针统一使用官方 CLI User-Agent，CLI 身份版本更新为 `0.2.120`。
- 无新增数据库迁移。官方 tag 内 `backend/cmd/server/VERSION` 仍为 `0.1.180`，本 Fork 按 release tag 设为 `0.1.181`；Kiro、XorPay、Access Ban、Kiro→Claude、提示词审计、订阅重置卡、Ops、VersionBadge、GLM 套餐、支付体验和 UI 品牌全部保留。

## v0.1.180 整合内容

- 合入 OpenAI 重置卡按用量阈值自动使用、Responses/Chat/WS Fast mode `service_tier` 全链路传递与按上游实际档位计费。
- 合入模型列表响应读取上限、模型广场上下文阶梯/渠道分时定价、Ops 错误详情返回列表，以及实验性 OAuth 出站传输插件。
- 新增迁移 `229_plugins.sql`、`230_plugin_artifacts.sql`；Wire 同时保留 Kiro/Kiro OAuth/IP Ban，并接入插件管理器与 OpenAI 自动重置服务。
- Kiro 继续进入共享平台目录、Composite 合法目标、渠道匹配和调度快照；Kiro 直连/中转账号表单语义、XorPay、Access Ban、Kiro→Claude、提示词审计、订阅重置卡、Ops、VersionBadge、GLM 套餐、支付体验和 UI 品牌全部保留。

## v0.1.179 整合内容

- 合入国产供应商自适应 API 协议、Composite Codex/Kimi/智谱/DeepSeek 路由、请求头覆写和 `/v1/responses/input_tokens`。
- 合入渠道 fast/flex 与上下文区间倍率、Anthropic Fast 计费、可配置代理探测目标，以及用量统计单次扫描聚合与索引优化。
- 新增迁移 `226_add_usage_log_effective_model_indexes_notx.sql`、`227_composite_routes_add_cn_providers.sql`、`228_channel_pricing_multipliers.sql`。
- 上游长上下文计费门控由“分组且账号开启”改为“任一开启”，升级后需核对存量分组计费配置。
- Kiro 继续进入共享平台目录、Composite 合法目标、渠道匹配和调度快照；XorPay、Access Ban、Kiro→Claude、提示词审计、订阅重置卡、Ops、VersionBadge、GLM 套餐、支付体验和 UI 品牌全部保留。

## v0.1.178 整合内容

- 合入 Kimi、智谱、DeepSeek 多协议供应商支持，包含分组、调度、计费、count_tokens、配额/余额监控与前端管理能力。
- 合入渠道监控配额快照模式、渠道模型分时倍率、OpenAI Team 联动熔断、OpenAI 账号批量设置、Grok 聚合用量与 Ollama 用量查询。
- 合入 Codex/Gemini/Claude/WS/Ops/i18n 等集中修复；渠道监控配额公开开关默认关闭。
- 官方迁移 `224_user_platform_quotas_add_cn_providers.sql`、`225_backfill_codex_fingerprint_seed.sql`、`225_channel_model_time_pricing.sql`、`226_channel_monitor_quota_mode.sql` 与 Fork 已部署的订阅重置卡 `224_create_user_subscription_reset_cards.sql`、`225_backfill_user_subscription_reset_cards.sql` 按完整文件名并存，禁止重命名既有迁移。
- Kiro、XorPay、Access Ban、用户端 Kiro→Claude、提示词安全审计、订阅重置卡、Ops、VersionBadge、GLM 套餐、支付体验及 UI 品牌等全部定制继续保留。
## v0.1.177 整合内容

- 合入迁移 `222_group_usage_daily_rollups.sql` / `223_group_usage_rollup_timezone.sql`，为分组用量建立日汇总并跟随服务端配置时区；分组页与仪表盘统计提供 `today` / `yesterday` / `total`，避免大数据量下重复扫描明细。
- 合入 Codex remote compaction v2：OAuth 会话请求补齐 `remote_compaction_v2` beta header，原生 v2 保留 `/responses` 路由，账号压缩测试改用 v2 原生探测。
- 合入 `x-codex-turn-state` 的 HTTP/SSE/WS 回传与来源记录，已知状态若由另一账号签发则在上游请求前剥离，防止跨账号回显；Codex 指纹收敛默认改为关闭、仅显式配置后 opt-in，并覆盖透传路径。
- 修复 Grok 长上下文阶梯仅受分组开关控制，以及带版本号的 image/video/audio 媒体模型不再误继承文本 token 价；修复账号页自动刷新偏好在页面加载时被覆盖。
- 官方 v0.1.177 tag 内 `backend/cmd/server/VERSION` 是 0.1.176；本 Fork 按 release tag 设为 0.1.177。
- Kiro、XorPay、Access Ban、用户端 Kiro→Claude、提示词安全审计、套餐续期、Ops 扩展、VersionBadge 禁用在线更新、GLM 套餐分类、支付体验及 UI 品牌等全部定制继续保留。

## v0.1.176 整合内容

- 合入 Grok 4.6（`grok-4.6` / `grok-4.6-latest`）目录、官方定价与 JWT 订阅档位识别（free / SuperGrok / Heavy / Lite）。
- 合入分组逐模型定价：`model_pricing` 与 `long_context_pricing_enabled`，解析链为 Group → Channel → 内置；关闭长上下文时 token 模型只取最低档。
- 合入原生 `POST /x_search`（仅 Grok 分组），Chat↔Responses 保留 x_search 过滤字段；Gateway 兼容路径与官方路径均挂 Access Ban（`ipBanAnthropic`）。
- 合入备份 leader 锁、渠道缓存失效、定价冲突检测、Responses 探测、Realtime 音频计费、未登记 Grok 文本模型计费等修复。
- 新增迁移 `221_group_model_pricing.sql`（`long_context_pricing_enabled` 默认 `TRUE`）。官方 tag 内 VERSION 仍为 0.1.175，本 Fork 按 release tag 设为 0.1.176。
- 迁移 `157` 继续同时包含 `kiro` + `grok`，`159`/`160` Access Ban 迁移继续保留；分组 `oneof` 仍含 `kiro`；Kiro 缓存模拟 UI 与逐模型定价 UI 并存。Kiro、XorPay、Access Ban、用户端 Kiro→Claude、VersionBadge 禁用在线更新、GLM 套餐分类和支付定制全部保留。

## v0.1.175 整合内容

- 合入 Codex OAuth 设备指纹收敛（off/device/session/full），减少上游可见的设备数和会话数。
- 合入按上游响应模型计费，渠道可选择以上游实际返回的模型作为计费基准，并保留官方对准入过宽的安全收紧。
- 合入大文件备份分卷上传与恢复；管理端备份页保留 Fork 的 ConfirmDialog / 密码弹窗，同时支持分卷下载列表。
- 合入简单模式下显示安全审计菜单、Composite 分组图片生成权限开关、API Key 配额/到期输入校验，以及运营监控内存容量显示优化。
- 合入 HTML 403 不再误罚账号、OpenAI 个人订阅到期不被 workspace 覆盖、Responses 空 completed 流 failover、确定性 400 透传、嵌套 usage 解析、TTFT、Codex 容量退避、Grok usage 守卫、User-Agent 指纹校验等修复。
- 官方无 v0.1.174 tag；官方 v0.1.175 tag 内 `backend/cmd/server/VERSION` 仍为 0.1.173，本 Fork 按 release tag 设为 0.1.175。
- 无新数据库迁移。Kiro、XorPay、Access Ban、用户端 Kiro→Claude、VersionBadge 禁用在线更新、GLM 套餐分类和支付定制全部保留。

## v0.1.173 整合内容

- 合入 Grok 邮箱密码 SSO、refresh token 重认证与 Redis 跨实例 OAuth 会话，补齐凭据脱敏、失败恢复和并发刷新链路。
- 合入 Grok 媒体 Voice、视频/搜索计费及账号调度能力，并完善免费额度软门禁、媒体账号资格与上游模型观测。
- 合入渠道监控 V2 的被动聚合、错误分类、趋势/矩阵与安全默认，支持 V1/V2 显式切换、温和回填和隐私化吞吐量展示。
- 合入邮箱域名限量注册、Gemini 图片输出计量与错误策略修复，以及 OpenAI Responses、Messages、WebSocket、图像和搜索计费/路由修复。
- 新增迁移 `194`–`206` 与 `217`–`220`，覆盖渠道监控 V2、分组视频/Voice/搜索定价，并备份后清理非 Grok/非 composite 分组的视频价格。
- 破坏性默认变化：渠道监控保持 V1、V2 改为显式启用；V2 吞吐量默认隐藏；Grok 免费额度软门禁默认启用；非 Grok/非 composite 视频价格会由迁移 `220` 备份后清空。
- Kiro、XorPay、Access Ban、用户端 Kiro→Claude、VersionBadge 禁用在线更新、GLM 套餐分类和支付定制全部保留。

## v0.1.172 整合内容

- 合入安全加固与上游响应模型审计，新增迁移 `194`/`195`，补齐响应模型记录、错配查询索引及相关用量查询能力。
- 合入订阅日额度按午夜重置、金额按数据库 `NUMERIC(20,8)` 精度量化，避免日窗口与高精度金额口径漂移。
- 合入网关、OpenAI/Grok/Antigravity 模型兼容与转发、腾讯验证码、Ops 日志、代理超时及模型广场等集中修复。
- 官方 v0.1.172 tag 内 `backend/cmd/server/VERSION` 仍为 0.1.171；本 Fork 按 release tag 设为 0.1.172。
- 迁移 `157` 继续同时包含 `kiro` + `grok`，`159`/`160` Access Ban 迁移继续保留；Kiro、XorPay、Access Ban、Kiro→Claude、VersionBadge、支付与订阅定制全部保留。

## v0.1.171 整合内容

- 合入腾讯天御、阿里云验证码 2.0，与 Turnstile 三选一，并覆盖注册、登录、找回、OAuth 与 Passkey 门禁。
- 合入 Codex 出站身份统一与版本同步、composite 推理强度、OpenAI reset credit 缓存、Messages 临时错误 failover、WS/调度取消和模型广场图片价格修复。
- 合入退款 `require_force`、Stripe 幂等、订阅行锁、token refresh 单飞与计费失败用量留痕。
- 保留 Kiro/XorPay/Access Ban、Kiro→Claude、续期日卡与备注语义、Fork 品牌/交互及 VersionBadge 禁用在线更新。
- 官方 tag 的 `backend/cmd/server/VERSION` 遗漏仍为 0.1.170；本 Fork 明确修正为 0.1.171。

## v0.1.170 整合内容

- 合入分组级利润控制、请求定价时刻锁定、槽位后二次复核、认证缓存失效迁移 `192`/`193` 与 `profit-preview` 离线预演工具；Kiro 仍保留原有粘性 TTL 与计费口径，利润控制平台范围遵循上游五个平台。
- 合入 API Key 全平台上游倍率探测、可选倍率自动同步、托管倍率编辑保护和列表同步来源提示。
- 合入 Anthropic 流中断部分用量计费、OpenAI WebSocket/Responses/Codex 修复、Grok 计费事件过滤、订阅窗口对齐和 SMTP 一致性修复。
- 合入内容审核代理、账号筛选结果全选、并发批量删除与首页精简模式；继续使用 Fork 的确认弹窗、Kiro→Claude 别名和首页品牌定制。

## v0.1.169 整合内容

- 合入上游 URL 路径片段闭集校验（`upstream_path_guard` / `guardResponsesSubpath`），修复 GHSA-vrxq-qm4h-6hgg，同时保留 Gateway 上的 Access Ban（`ipBanAnthropic` / `ipBanGoogle`）中间件。
- 合入 OpenAI 代理断流熔断 fail-open、`gateway.openai_proxy_stream_circuit.disabled` 配置项，以及容器 `no-new-privileges`。
- 合入 glm-5.2 独立兜底定价、GPT-5.6 Luna/Terra 费率更新、Anthropic count_tokens 剥离 `max_tokens`、Claude auto 分类器识别修复。
- 合入 SMTP 标准邮件格式、Qwen3Guard 辅助字段兼容、临时不可调度账号跳过 Token 刷新、可用渠道组合模型按平台展示。
- 合入订阅到期标签与套餐卡片标题可读性修复；用户端继续保留 Kiro→Claude 别名，并继续隐藏倍率展示。
- 合入 release 定价兜底资源打包修复与 Passkey 部署说明补充。

## v0.1.168 整合内容

- 合入 Passkey 登录、注册/撤销密码确认、后台开关与 WebAuthn 配置校验，同时保留 Access Ban 的认证拦截与 IP Ban 依赖注入。
- 合入模型广场、分组级模型定价展示和可选 JWT 鉴权，并保留 Kiro 在用户端统一显示为 Claude 的平台别名规则。
- 合入 Kimi K3/1M 后缀支持、Claude Sonnet 5 状态别名、模型 ID 快速复制和 GPT-5.6 `max` 推理强度兼容。
- 合入 Codex API Key Web Search、OAuth system cache breakpoint、透传优先于模型映射及 Anthropic 消息 ID 格式修复。
- 合入 OpenAI Live 会话 store 故障容错、显式 setup bypass，以及用户/API Key 限定列更新与并发丢失更新保护。
- 合入提示词安全审计配置解密恢复与保存死锁修复，同时保留 Fork 的独立扫描引擎、策略、事件和管理控制台。

## v0.1.166 整合内容

- 合入面板 API 分级限流，认证接口按用户、公开接口按安全客户端 IP 计数，同时保留 Access Ban 的认证与网关拦截链路。
- 合入 Antigravity OpenAI 兼容加固、Codex Responses/Anthropic 工具调用配对及账号切换 reasoning 清理。
- 合入 OpenAI WebSocket 分轮模型计费、最终上游模型统计、模型映射计费与 Gemini 3.6 Flash 定价修复。
- 合入系统设置部分更新保护、显式 `CONFIG_FILE`、Grok 402 暂停、Gemini 重试和计费探针时间解析修复。
- 合入多币种支付看板、请求 ID/路由用户筛选、可选推广码、移动端渠道列表和下拉框边界修复，同时保留 XorPay 与 Fork UI。
- 合入 Caddy SSE 去缓冲、图像与遥测依赖安全升级，并保留 Fork 已使用的更高版本 `golang.org/x/image`。

## v0.1.165 整合内容

- 合入 OpenAI Live WebSocket 网关、分组级 Live 开关、平台 attestation 与对应请求计费类型。
- 合入跨请求 `session_id` 持久化，同时保留 Fork 的 Kiro Credits 用量字段与写入/查询链路。
- 合入注册邮箱别名规范化和并发去重，兼容 Fork 原有邮箱格式限制与用户管理逻辑。
- 合入 Ollama Cloud 按模型刷新去抖、PostgreSQL 16 兼容和抓取下限修复。
- 合入 Responses item ID/namespace、Gemini 图片响应、Grok/OpenAI 重试冷却及公告预览样式修复。
- 合入 Claude Opus 5 定价与模型白名单，同时保留 Fork 的 Thinking、Sonnet/Haiku 和 Kiro 映射模型。

## v0.1.164 整合内容

- 合入聚合分组、模型路由规则、路由预览和按实际模型计费，并允许显式路由到 Fork 的 Kiro 平台。
- 合入 Ollama Cloud 官方用量自动刷新与后台配置。
- 合入支付宝移动端预下单深链，同时保留 XorPay 和付款金额/到账金额分离展示。
- 合入 OpenAI 账号测试/透传/代理隔离、Grok 402 冷却、渠道定价归一化、CC Switch 导入和审计脱敏修复。

## 历史整合内容

- 合入官方 v0.1.161 的安全开关、入口拒绝日志降噪和鉴权边界强化。
- 合入鉴权缓存失效 outbox、健康检查及相关数据库迁移。
- 合入 Grok 受保护视频内容代理、媒体模型映射和免费账号探测修复。
- 合入 OpenAI WebSocket turn 生命周期、流式错误处理和 Responses 兼容修复。
- 合入过期套餐重新分配修复，并与 Fork 的套餐叠加和手动重置逻辑合并。
- 合入 Docker 跨架构构建、Redis 启动参数和上游计费倍率展示修复。
- 合入官方 v0.1.162 的客户端 IP 配置、异步生图对象存储后台配置、Grok 工具缓存与 Codex/计费修复。
- 合入官方 v0.1.163 的分组级 OpenAI 推理策略、Grok `/responses/compact`、Redis ACL 用户名与优雅关停用量清理。
- 合入官方 v0.1.163 的调度、SSE、故障转移计费、移动端布局、套餐周期与币种展示修复，同时保留用户端倍率隐藏和 Kiro→Claude 别名。

## 后续同步红线

- 三方合并必须以上一次官方版本为基线，不能用官方整树覆盖 Fork。
- 账号处理器的依赖注入参数必须保持 `kiro` 在前、`grok` 在后；其他服务按各自函数签名传参，两者都必须存在。
- `157_user_platform_quotas_add_grok.sql` 相关结构必须同时兼容 Kiro 与 Grok。
- Access Ban 的服务、路由和网关中间件不得因官方安全中间件更新而被移除。
- `wire.go`、`wire_gen.go`、网关路由、套餐服务、Ops 服务和设置页属于高冲突文件，合并后必须运行对应测试。
- 同步订阅链路时必须保留迁移 `224`/`225`、购买来源幂等键、有效期快照、过期重开、旧 `reset-daily` → 1 天卡映射，以及 `manual_reset_credits` 兼容镜像。

*最后更新：2026-11-11*
