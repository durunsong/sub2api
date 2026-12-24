# image-studio-loading-feedback 实施任务

[批次总览 #10 电商生图工作台](https://github.com/durunsong/sub2api/issues/10) · [本项 Issue #11](https://github.com/durunsong/sub2api/issues/11) · 目标分支 `main`。依赖：无。本项负责加载状态专项 E2E；最终整批由 #27 汇总

## 实现与专项验收

- [x] 1. 核实依赖 Change 已提供的接口与现有模块，记录本项 Issue、入口、前置数据和成功结果对应关系。
- [x] 2. 为主要流程、异常边界和原有行为兼容编写最小回归测试，确认每条验收标准均有可判定断言。
- [x] 3. 按 design.md 实现最小纵向切片；复用现有能力，保留权限、审核、计费、用户隔离和隐私边界。
- [x] 4. 运行本 Change 相关单元/契约测试与类型检查；记录实际命令、退出码、测试数量和未覆盖环境。
- [ ] 5. 按 Issue 核对：扩展 PromptLibraryDialog.spec.ts 与 BlobImage 测试，覆盖命中缓存、延迟、乱序、失败重试和卸载。；用 image-studio-motion、preview、panels 相关 E2E 验证移动端/暗色/减少动画，加载前后卡片尺寸一致，重试 generate 请求数为 0。。
- [x] 6. 实现并运行本 Issue 负责的专项 E2E（真实用户入口、关键前置数据、成功结果与失败场景）；使用 mock，断言收费调用次数/无自动重放；保存可复现命令和结果。
