# image-studio-ecommerce-skill-catalog 实施任务

[批次总览 #10 电商生图工作台](https://github.com/durunsong/sub2api/issues/10) · [本项 Issue #14](https://github.com/durunsong/sub2api/issues/14) · 目标分支 `main`。依赖：[#11 补齐图片加载骨架与失败重试](https://github.com/durunsong/sub2api/issues/11)、[#12 接入用户端电商创作入口](https://github.com/durunsong/sub2api/issues/12)。完整链路 E2E 由 #27 承担；本 Change 对自己的模块和验收标准负责。

## 实现与专项验收

- [x] 1. 核实依赖 Change 已提供的接口与现有模块，记录本项 Issue、入口、前置数据和成功结果对应关系。
- [x] 2. 为主要流程、异常边界和原有行为兼容编写最小回归测试，确认每条验收标准均有可判定断言。
- [x] 3. 按 design.md 实现最小纵向切片；复用现有能力，保留权限、审核、计费、用户隔离和隐私边界。
- [x] 4. 运行本 Change 相关单元/契约测试与类型检查；记录实际命令、退出码、测试数量和未覆盖环境。
- [x] 5. 按 Issue 核对：固定基线数据测试验证 25/88 和 12 个唯一技能 ID；对照总览逐一验证输入、输出及依赖，后续版本不写死数量。；离线搜索、收藏、最近、清空筛选及无结果可用；只浏览目录时付费请求为 0。。


详细命令、环境、结果和限制见 [verification.md](verification.md)。
