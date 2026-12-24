# image-studio-ecommerce-skill-pack 实施任务

[批次总览 #10 电商生图工作台](https://github.com/durunsong/sub2api/issues/10) · [本项 Issue #15](https://github.com/durunsong/sub2api/issues/15) · 目标分支 `main`。依赖：[#14 内置技能目录与场景模板](https://github.com/durunsong/sub2api/issues/14)。完整链路 E2E 由 #27 承担；本 Change 对自己的模块和验收标准负责。

## 实现与专项验收

- [x] 1. 核实依赖 Change 已提供的接口与现有模块，记录本项 Issue、入口、前置数据和成功结果对应关系。
- [x] 2. 为主要流程、异常边界和原有行为兼容编写最小回归测试，确认每条验收标准均有可判定断言。
- [x] 3. 按 design.md 实现最小纵向切片；复用现有能力，保留权限、审核、计费、用户隔离和隐私边界。
- [x] 4. 运行本 Change 相关单元/契约测试与类型检查；记录实际命令、退出码、测试数量和未覆盖环境。
- [x] 5. 按 Issue 核对：提供可复跑的离线构建/验证命令及成功、拒绝夹具；无变化重复执行不产生新版本。；测试两来源独立推进、篡改失败和旧版可用；为客户端交付至少两个合法版本和一个坏包，不要求真实发布。。


详细命令、实际来源许可状态、密钥与发布限制见 [verification.md](verification.md)。
