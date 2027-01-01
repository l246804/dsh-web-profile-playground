# 01 手动预览

<p><a href="./README.md">English</a> · 中文</p>

用 `clean` 与 `seeded` 目标演示手动预览和成对的 `prepare`/`stop` 命令。共用前提和命令入口见[示例总览](../README.zh.md)。

## 演示内容

不带 `--scenario` 启动目标并打开返回页面。`clean` 只有隔离基线，`seeded` 额外加入工作区文件、DSH 家目录文件、操作系统家目录点文件、profile patch 和凭据。只声明需要的目标。

## 文件与配置

- `playground.config.ts`：`defineConfig` 入口，`scenarios: []`。
- `targets.ts`：`clean` 与 `seeded` 目标。
- `env.ts`：加载本目录 `.env`，导出 `apiKeyEnv` 和读取 `PLAYGROUND_CONTAINER_COMMAND` 的 `containerCommand`。
- `fixtures/hello.txt`：复制到 `seeded` 工作区的资产。

| 目标 | 内容 |
| --- | --- |
| `clean` | 空种子（`{}`）和核心隔离基线 |
| `seeded` | 工作区 `README.md`、`notes/todo.md`、`fixtures/hello.txt`、`$DSH_HOME/AGENTS.md`、`~/.profile`、`profile.patch` 和 `env` |

`seeded` 把 `locale` 设为 `{ preference: "zh" }`，把 `permission` 默认预设设为 `unattended`（`sandbox: "workspace-write"`、`approval: "never"`）。按 `targets.ts` 注释取消 `agent-default-model` 可换默认模型。

## 运行与验证

完成共用构建后在本目录执行。两个命令使用相同的 `--target`：

```sh
node ../../dist/cli.mjs prepare --target clean
# prepare 打印 worker <slug>: <url>，clean 的 slug 是 clean。
node ../../dist/cli.mjs stop --target clean
# stop 打印 stopped <slug> (target <target>, scenario -)。
```

打开网址操作页面。工作实例运行时运行 `prepare --target clean --reuse` 可再次打印网址。需要保留旧文件重建时加 `--reset`，旧目录移到 `stateDir/archive/<slug>/<timestamp>/`，并打印 `archived <path>`。

带种子环境把两个命令的 `--target clean` 换成 `--target seeded`，其 slug 为 `seeded`。

### 在其他项目封装成对脚本

把示例复制到安装了 `dsh-web-profile-playground` 的项目后加入：

```json
{
  "scripts": {
    "playground:prepare": "dsh-wpp prepare --config ./playground.config.ts",
    "playground:open": "dsh-wpp prepare --target clean --reuse --config ./playground.config.ts",
    "playground:stop": "dsh-wpp stop --config ./playground.config.ts"
  }
}
```

在你自己的项目中运行 `pnpm run playground:prepare --target clean` 和 `pnpm run playground:stop --target clean`。反复运行 `pnpm run playground:open` 会再次打印运行中的 `clean` 网址，运行 `pnpm run playground:open --reset` 则重建它。本仓库的示例没有承载这些脚本的 `package.json`，在这里请使用上面的 `node ../../dist/cli.mjs` 命令。

## 模型凭据

复制 `.env.example` 为 `.env` 并设置 `DEEPSEEK_API_KEY`，或在终端导出。宿主机有密钥时，`seeded` 才通过 `env` 传入 `${DEEPSEEK_API_KEY}`。没有密钥时 `env` 为 `{}`，页面照样打开，会话没有模型凭据。
