# 04 pstack custom

把 dsh-pstack 的 playground 需求映射到这套 core，不改 core。三个 target：

| target | 内容 |
| --- | --- |
| `bare` | 空 seed |
| `native` | 不装 dsh-pstack。`mounts` 只读挂载 `./native/pstack` 到 `/dsh/native`，`profile.patch` 用 `insert` 加一行 `@deepseek-ai/dsh-skill-filesystem`，`bundledSkillDir: "/dsh/native/skills"` |
| `withPlugin` | `profile.packages: ["./vendor/dsh-pstack.tgz"]`；`home.files` 种 `pstack/settings.json`、`pstack/models.json`、`AGENTS.md`；`env` 传 key；`profile.patch` 设默认模型和 approval |

## 准备本地输入

`DSH_PSTACK_ROOT` 指向本地 dsh-pstack checkout，默认 `../../../dsh-pstack`。在本目录执行：

```sh
node scripts/prepare-pstack.mjs
```

脚本做两件事：用 `pnpm pack` 生成 `vendor/dsh-pstack.tgz`（取自 `$DSH_PSTACK_ROOT`），把 `$DSH_PSTACK_ROOT/native/pstack` 复制到 `native/pstack/`。两者都在 `.gitignore` 里。手动做也可以：

```sh
pnpm --dir "$DSH_PSTACK_ROOT" pack --pack-destination vendor
mv vendor/dsh-pstack-*.tgz vendor/dsh-pstack.tgz
cp -R "$DSH_PSTACK_ROOT/native/pstack" native/pstack
```

## 运行

```sh
dsh-playground doctor
dsh-playground prepare --target withPlugin --scenario poteto-default --json > prepare.json
node scripts/summarize.mjs prepare.json
dsh-playground stop --target withPlugin --scenario poteto-default
```

没有链接包时用 `node ../../dist/cli.mjs` 代替 `dsh-playground`（先在仓库根执行 `vp install && vp run build`）。

`prepare --json` 在 stdout 写一行 JSON 信封。`scripts/summarize.mjs` 读 `data.home` 的目录列表和 `home/sessions`，写本目录的 `report.json`。这个脚本只是插件侧自己的可选报告，core 不感知它，也没有 report 命令。

manual preview 可以看 `native` target：`dsh-playground prepare --target native`。

## 从旧 dsh-pstack/playground 迁移

| 旧 playground | 现在 |
| --- | --- |
| `variant: "native"` | `native` target：`mounts` 加 `profile.patch` 的 `@deepseek-ai/dsh-skill-filesystem` 行 |
| `variant: "adapted"` | `withPlugin` target：`profile.packages: ["./vendor/dsh-pstack.tgz"]` |
| environment matrix（`environment`、`enabledPluginPackages`） | 每个 environment 定义一个 target，`enabledPluginPackages` 写进该 target 的 `profile.packages` |
| `writePstackSettings(paths, potetoDefault, settings)` | `home.files["pstack/settings.json"]`，`{ "version": 1, "potetoDefault": true }` |
| `writeRoleFile(paths, config.roleModels)` | `home.files["pstack/models.json"]`，`{ "version": 2, "roles": { ... } }` |
| `mountNativeTree(paths)` | `mounts: [{ source: "./native/pstack", target: "/dsh/native", readonly: true }]` |
| `writeHomePatch` 的隔离行 | core 自动写 home 层；用户 `profile.patch` 写 profile 层 |
| `providers`、`testModel`、`roleModels` | `profile.patch` 的 `agent-default-model`、`llm-*` 行；角色路由进 models.json |
| scenario 的 `variants` / `environments` | `targets: ["native", "withPlugin"]` |
| scenario 的 `kind`、`capability`、`gap` | core 没有这些字段，放在自己的文档或脚本里 |
| `copyCredentials` | `home.files[".env"]` 或 target `env` 的 `${VAR}` |
| `--variant ... --environment ...` | `--target <name>`，必填 |

`home.files` 也能放 `.cursor/rules/pstack-models.mdc` 这样的旧规则文件来试旧规则处理，配置里没默认写，可以自己加一条。

## 网络与 baseURL

默认 `runtime.networkMode` 是 `"bridge"`。容器里的 `127.0.0.1` 是容器自己。宿主机本地端口的模型网关（比如 `http://127.0.0.1:8317/v1`）要在 `profile.patch` 的行里把 `baseURL` 写成 `http://host.docker.internal:8317/v1`。bridge 模式下 CLI 自动加 `--add-host host.docker.internal:host-gateway`。只有 `networkMode: "host"` 时才能直接写 `127.0.0.1`。CLI 不会改写你的 patch 字符串。
