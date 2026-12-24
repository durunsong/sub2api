# 验证记录

- Issue：[#15 构建可审核的技能更新包](https://github.com/durunsong/sub2api/issues/15)，总览：[#10 电商生图工作台](https://github.com/durunsong/sub2api/issues/10)。目标 `main`。前置 Change #14 的 PR 为 https://github.com/durunsong/sub2api/pull/31；本分支以该 PR 提交 `1b2431618` 为集成基线，PR 合并顺序为 #28 → #29 → #31 → 本 PR。当前远端 main SHA `c3b1efb3a4d81a8b33159ff0d37066134ff62fdc`。
- 工程标准库：AGENTS.md 没有绑定。GitHub 对 `liangwei0101/engineering-standards` 返回 404；无完整标准库 SHA、匹配 `CASE.md`、正反例或验证入口。替代依据为项目 `AGENTS.md`、OpenSpec、Node 内置加密/文件 API 及拒绝式包验证测试。
- 功能参考来源按完整 SHA 锁定：`liangdabiao/ecom-details-image` `fb502cca8d7bf06b8dd110be505986a24d4ebf0d`；`xianyu110/ecommerce-image-skills` `f4566fdc812584425728862ad8e08c90883d81ee`。通过 GitHub tree API 检查到第一来源没有 LICENSE/COPYING；第二来源在该 SHA 有 MIT `LICENSE`。没有复制源文件。第一来源授权未确认，所以来源锁将发布审批保持 false；工具在输入中未获批准许可时拒绝产物。
- 环境：macOS arm64，Node `v22.23.2`。生产工具只使用 Node 内置模块；无新增依赖。测试密钥为每轮临时生成的 Ed25519 测试密钥，不进入仓库并在测试清理时删除。
- TDD：先添加拒绝危险路径/重复 ID/未批准许可/缺失依赖/客户端标记不一致与签名篡改的测试；起初因 pack 模块不存在失败。实现后以下用例通过。
- `node --test tools/ecommerce-skill-pack/pack.spec.mjs`：4 项通过，覆盖验证拒绝、添加/删除/重命名/改动和逐来源 SHA 差异、确定性签名、回退元数据防篡改、未知公钥拒绝、离线 CLI、无变化不发布与拒绝覆盖既有输出。
- `node tools/ecommerce-skill-pack/cli.mjs check --base tools/ecommerce-skill-pack/fixtures/base.json --candidate tools/ecommerce-skill-pack/fixtures/candidate.json`：成功，报告条目修改/新增、来源 SHA 更新和资源变化。
- `node tools/ecommerce-skill-pack/cli.mjs check --base tools/ecommerce-skill-pack/fixtures/base.json --candidate tools/ecommerce-skill-pack/fixtures/base.json`：成功报告 `noChanges: true`；相同输入不会生成新版本，build 路径对此拒绝。
- `node --check tools/ecommerce-skill-pack/cli.mjs`、`node --check tools/ecommerce-skill-pack/pack.mjs`、`git diff --check`：通过。
- `npx --offline @fission-ai/openspec validate --strict image-studio-ecommerce-skill-pack`：通过。
- 未运行：前端 typecheck/build/lint/E2E，本 Change 只增加 Node 维护工具和 OpenSpec 文档，没有前端运行代码。生产来源包构建/验签未宣称通过：实际来源许可审批未全完成，且没有生产签名私钥和客户端信任公钥；README 说明须由受保护发布环境配置后再构建。
