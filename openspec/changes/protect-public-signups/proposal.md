## Why

共享网络的错误登录不应封禁整个出口。仅按地址限制无法区分同一网络内的新账号。

## What Changes

拆分验证码场景，增加注册专用的观察、验证和显式限制以及管理记录，统一拒绝文案。单独控制 IP 封禁管理菜单的可见性，不改变规则执行。

## Capabilities

### New Capabilities
- `signup-protection`: 自助注册风险与账号级登录保护。

## Impact

Fork 266，保留 Kiro、XorPay、OAuth 及旧 265 限额。
