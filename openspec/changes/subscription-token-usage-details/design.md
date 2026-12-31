## Decisions
GET /subscriptions 仅对本人有用量的永久订阅执行一次限时批量只读汇总。按订阅及公开请求模型统计 usage_logs 的输入、输出、缓存写入和读取，含零美元订阅请求。可选 token_usage_by_model 返回整数 Token；不输出上游映射字段。

monthly_usage_tokens 是实际累计总量和占比分母；token_quota_used、total、remaining 仍是基准口径。当前倍率仅标示现有配置并换算剩余量。日志不足的差额单列，超过总数或查询失败不展示不可靠明细。

## Risks and rollback
日志可能因清理或异步写入不完整。查询超时不阻塞余额返回；无写入、重试、补偿或迁移，前后端可独立回退，旧接口不伪造明细。
