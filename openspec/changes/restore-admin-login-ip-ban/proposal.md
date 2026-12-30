## Why

运营反馈有人持续尝试含 admin 的邮箱。仅按账号与 IP 计数无法覆盖同一地址更换邮箱的情况。

## What Changes

恢复原来的单次凭据错误封 IP 24 小时，与账号级限制并行；复用现有管理页面，不回填历史失败。

## Capabilities

### New Capabilities
- `admin-login-ip-ban`: 密码登录失败自动封禁来源 IP。

## Impact

密码认证、访问封禁及管理端说明。共享出口的其他用户也会受影响。不修改验证码、会话、权限或数据库结构。
