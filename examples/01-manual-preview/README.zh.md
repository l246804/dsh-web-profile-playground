# 01 手动预览

<p><a href="./README.md">English</a> · 中文</p>

不带场景的手动预览，用来对比纯基线环境与带种子配置的环境。

共用前提、在本仓库中调用命令行的方式以及验证流程见[示例总览](../README.zh.md)与随包的[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)。

## 文件

- `playground.config.ts`：`defineConfig` 入口，场景列表 `scenarios` 为空数组。
- `targets.ts`：`clean` 和 `seeded` 两个目标。
- `env.ts`：加载本目录的 `.env`、`apiKeyEnv` 和 `containerCommand`，其中 `containerCommand` 读取 `PLAYGROUND_CONTAINER_COMMAND`。

## 两个目标

| 目标 | 内容 |
| --- | --- |
| `clean` | 空种子配置，只有核心隔离基线 |
| `seeded` | 工作区文本文件与资产文件、`$DSH_HOME/AGENTS.md`、容器操作系统家目录下的 `.profile`、`profile.patch` 和 `env` |

`seeded` 目标的 `profile.patch` 做两件事：

- 把 `locale` 设为 `{ preference: "zh" }`，让界面显示中文。
- 把 `permission` 的 `defaultPreset` 设为 `unattended`，对应 `sandbox: "workspace-write"` 与 `approval: "never"`。

想换默认模型，按 `targets.ts` 里的注释取消 `agent-default-model` 那一行的注释。

## 运行示例

在本目录用仓库里构建好的命令行工具，不带 `--scenario` 启动任一目标：

```sh
node ../../dist/cli.mjs prepare --target clean
node ../../dist/cli.mjs prepare --target seeded
```

如果是在已把 `dsh-web-profile-playground` 装为开发依赖的其他项目里运行，把 `node ../../dist/cli.mjs` 换成 `pnpm exec dsh-wpp` 即可。在浏览器里打开实例网址手动操作。完成后，在本仓库用 `node ../../dist/cli.mjs stop --target clean` 停止，在其他项目中用 `pnpm exec dsh-wpp stop --target clean` 停止对应目标。需要重建某个目标并保留旧文件归档时，给 `prepare` 加上 `--reset`，停止与重置规则按[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)执行。

## 传 DEEPSEEK_API_KEY

`seeded` 只在宿主存在 `DEEPSEEK_API_KEY` 时，才通过 `env` 把 `${DEEPSEEK_API_KEY}` 传进容器。宿主可以设置该环境变量，也可以把 `.env.example` 复制为 `.env` 并填好。没有密钥时 `env` 是空对象，页面照样能打开，但会话缺少模型凭据。`.env` 里不要写 `DSH_HOME` 这类启动变量。
