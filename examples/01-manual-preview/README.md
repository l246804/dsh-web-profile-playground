# 01 manual preview

不带 scenario 的手动预览示例，用于对比“纯基线环境”和“预置种子环境”。

通用前置条件、CLI 命令替换方式（`node ../../dist/cli.mjs` 或 `dsh-playground`）以及验证流程见 [示例总览](../README.md) 和包内的 [验证 skill](../../skills/dsh-web-profile-playground/SKILL.md)。

## 文件

- `playground.config.ts`：`defineConfig` 入口（`scenarios: []`）。
- `targets.ts`：`clean` 和 `seeded` 两个 target。
- `env.ts`：加载本目录 `.env`、`apiKeyEnv` 和 `containerCommand`（读 `PLAYGROUND_CONTAINER_COMMAND`）。

## 两个 target

| target | 内容 |
| --- | --- |
| `clean` | 空 seed，只有 core 隔离基线 |
| `seeded` | `workspace.files`（`README.md`、`notes/todo.md`）、`workspace.assets`（`fixtures/hello.txt` 复制为 `fixtures/hello.txt`）、`dshHome.files`（写 `$DSH_HOME/AGENTS.md`）、`home.files`（写容器 OS 家目录下的 `.profile`）、`profile.patch`、`env` |

`seeded` 的 `profile.patch` 做两件事：
- 把 `locale` 设为 `{ preference: "zh" }`（界面中文）。
- 把 `permission` 的 `defaultPreset` 设为 `unattended`（`sandbox: "workspace-write"`、`approval: "never"`）。

想换默认模型，可以按 `targets.ts` 里的注释取消 `agent-default-model` 行的注释。

## 运行示例

在本目录执行（或按 [示例总览](../README.md) 把 `dsh-playground` 换成 `node ../../dist/cli.mjs`）：

```sh
dsh-playground doctor
dsh-playground prepare --target clean
dsh-playground prepare --target seeded
```

`prepare` 不带 `--json` 时会打印 `key`、`url` 和各目录宿主路径，以及 `skill` 路径（`SKILL.md`）。要程序读取这些字段或让验证 agent 接管，加 `--json` 后按 `SKILL.md` 的流程操作。

## 传 DEEPSEEK_API_KEY

`seeded` 只有在宿主存在 `DEEPSEEK_API_KEY` 时（设置环境变量，或把 `.env.example` 复制为 `.env` 并填好）才通过 `env` 把 `${DEEPSEEK_API_KEY}` 传进容器。没有 key 时 `env` 为空对象，页面照样能打开，但会话缺少模型凭据。`.env` 里不要写 `DSH_HOME` 这类启动变量。

## 停止与重置

```sh
dsh-playground stop --target clean
dsh-playground stop --target seeded
```

`stop` 只停容器，文件留在 `.dsh-playground/`。`prepare --target seeded --reset` 会先停旧容器，把旧 worker 目录移到 `.dsh-playground/archive/<key>-<时间戳>-<pid>/`（`--json` 返回值带 `archiveDir`），再重建新 worker。
