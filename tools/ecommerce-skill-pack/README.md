# 电商技能包维护工具

该工具只读取维护者提供的 JSON 声明，不访问网络，也不会执行任何来源仓库中的脚本。SHA、许可状态和是否可发布的审查记录在 `sources.lock.json`。当前场景源在锁定提交没有 LICENSE/COPYING，整体发布授权未获确认；`releaseApproved` 保持 `false`。技能源的锁定提交包含 MIT LICENSE，但这不代表另一来源或任何素材自动获得许可。

## 检查差异

```sh
node tools/ecommerce-skill-pack/cli.mjs check --base /path/to/base.json --candidate /path/to/candidate.json
```

命令会独立列出条目新增、删除、重命名、字段/参数变化、资源变化及各来源 SHA 变化。条目依赖环、重复/断链 ID、未批准许可、危险或重复资源路径、超过 1 MiB 的资源、非法版本和客户端兼容标记不匹配都会阻断检查。声明包总计上限为 4 MiB。JSON 资源以文本内嵌，不接受可执行文件。

可用合成夹具进行离线演练：

```sh
node tools/ecommerce-skill-pack/cli.mjs check --base tools/ecommerce-skill-pack/fixtures/base.json --candidate tools/ecommerce-skill-pack/fixtures/candidate.json
```

夹具使用 `example.invalid` 来源和测试许可标记，不代表任何上游内容、授权或可发布版本。`node --test tools/ecommerce-skill-pack/pack.spec.mjs` 会生成临时 Ed25519 密钥，验证可重复签名、篡改拒绝、未知密钥拒绝、CLI 构建与验签；测试密钥在测试结束后删除。

## 受信签名构建

只有许可/兼容性人工审查完成，且发布环境已通过受保护密钥管理配置 Ed25519 私钥后，才构建候选包。私钥文件需仅允许拥有者读写（`0600`），不入库、不作为 CLI 参数传递。公钥由客户端受信更新 Change 固定，发布操作者必须核对生成包的 `keyID` 与该受信公钥。构建采用不覆盖输出路径的写入：

```sh
ECOMMERCE_PACK_SIGNING_KEY_FILE=/protected/path/ecommerce-signing-key.pem \
  node tools/ecommerce-skill-pack/cli.mjs build \
  --base /path/to/base.json \
  --candidate /path/to/candidate.json \
  --out /path/to/new-version.json
```

验证包：

```sh
node tools/ecommerce-skill-pack/cli.mjs verify \
  --package /path/to/new-version.json \
  --public-key /path/to/trusted-public-key.pem
```

签名覆盖规范化后的完整目录、版本、变更日志和回退指针；相同输入与同一 Ed25519 私钥生成相同摘要/签名。`build` 拒绝无差异发布，并在包内记录上一版回退指针。客户端升级级别的能力被显式标记，不能伪装成声明热更新。

当前锁定来源未全部许可批准，也没有生产签名私钥或客户端信任公钥，因此本 Change 只交付构建器和可重复的测试夹具，不声称已生成可发布的上游更新包。完成审查及安全配置前不得发布。
