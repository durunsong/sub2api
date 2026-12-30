## ADDED Requirements

### Requirement: Admin login IP ban
系统 SHALL 在邮箱本地部分包含 admin（忽略大小写）且凭据错误时，对符合策略的可信公网来源 IP 封禁 24 小时。

#### Scenario: First credential error
- **WHEN** 密码不匹配或账号不存在
- **THEN** 保持原登录错误，记录 admin_login_failure，管理页可查，受保护的认证与网关请求按 IP 拦截，不因更换邮箱而放行

#### Scenario: Exceptions
- **WHEN** 登录成功、仅域名含 admin、验证码不通过、服务异常、地址无效或为内网
- **THEN** 不新增自动封禁

#### Scenario: Manual override and expiry
- **WHEN** 已存在同 IP 规则
- **THEN** 不覆盖人工或已停用规则，不延长生效中的封禁，仅续期已过期的启用自动规则，原账号级防护继续独立计数
