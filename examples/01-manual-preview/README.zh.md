# 01 手动预览

<p><a href="./README.md">English</a> · 中文</p>

一个带 `clean` 与 `seeded` 两个目标的手动预览示例，演示对称的 `prepare` 与 `stop` 启停方式。

共用前提和命令入口见[示例总览](../README.zh.md)。

## 演示内容

不带 `--scenario` 启动任一目标，打开返回的页面自己操作。`clean` 只有核心隔离基线。`seeded` 额外加入工作区文件、DSH 家目录文件、容器操作系统家目录下的点文件、profile patch 和凭据。两个目标对应手动预览最常见的两种初始状态，不需要基线对照时可以只声明其中一个。

## 文件与配置

- `playground.config.ts`：`defineConfig` 入口，场景列表 `scenarios` 为空数组。
- `targets.ts`：定义 `clean` 和 `seeded` 两个目标。
- `env.ts`：加载本目录的 `.env`，导出 `apiKeyEnv` 和 `containerCommand`，其中 `containerCommand` 读取 `PLAYGROUND_CONTAINER_COMMAND`。
- `fixtures/hello.txt`：由 `seeded` 目标复制进工作区的资产文件。

### 两个目标

| 目标 | 内容 |
| --- | --- |
| `clean` | 空种子配置（`{}`），只有核心隔离基线 |
| `seeded` | 工作区 `README.md` 与 `notes/todo.md`、资产 `fixtures/hello.txt`、`$DSH_HOME/AGENTS.md`、`~/.profile`、`profile.patch` 与 `env` |

`seeded` 目标的 `profile.patch` 设置两项内容：

- `locale` 设为 `{ preference: "zh" }`，让界面显示中文。
- `permission` 的 `defaultPreset` 设为 `unattended`（`sandbox: "workspace-write"`、`approval: "never"`）。

想换默认模型，按 `targets.ts` 里的注释取消 `agent-default-model` 那一行的注释。

## 运行与验证

按[示例总览](../README.zh.md)完成共用构建后，在本目录执行。`prepare` 和 `stop` 使用相同的 `--target` 参数成对启停：

1. 不带 `--scenario` 启动目标：

   ```sh
   node ../../dist/cli.mjs prepare --target clean
   ```

   完成标志：`prepare` 退出码为 0，并打印 `worker <slug>: <url>`；`clean` 目标的 `slug` 就是 `clean`。

2. 在浏览器里打开实例网址自己操作页面。
   完成标志：页面加载完成，并显示所选目标的工作区。

3. 完成后停止工作实例：

   ```sh
   node ../../dist/cli.mjs stop --target clean
   ```

   完成标志：`stop` 退出码为 0，并打印 `stopped <slug> (target <target>, scenario -)`。

4. 需要重建工作实例并保留旧文件时，给 `prepare` 加 `--reset`。旧工作实例目录会先移到 `stateDir/archive/<slug>/<timestamp>/` 下。
   完成标志：`prepare` 打印新的实例网址；存在旧工作实例时还会打印一行 `archived <path>`。

要运行带种子配置的环境，把上述命令中的 `--target clean` 换成 `--target seeded`，此时 `slug` 变为 `seeded`，`stop` 也传 `--target seeded`。

### 在你自己的项目里封装成对脚本

把示例复制到安装了 `dsh-web-profile-playground` 的项目后，可以在项目的 `package.json` 的 `scripts` 里写成对脚本（启动和停止传相同的参数）：

```json
{
  "scripts": {
    "playground:prepare": "dsh-wpp prepare --config ./playground.config.ts",
    "playground:stop": "dsh-wpp stop --config ./playground.config.ts"
  }
}
```

对应使用 `pnpm run playground:prepare --target clean` 启动，用 `pnpm run playground:stop --target clean` 停止。本仓库内的示例目录没有自己的 `package.json`，请直接使用上面的 `node ../../dist/cli.mjs` 命令运行。

## 模型凭据

按[示例总览](../README.zh.md)的说明，把 `.env.example` 复制为 `.env` 并填入 `DEEPSEEK_API_KEY`，或在终端导出该变量。宿主机存在密钥时，`seeded` 才通过 `env` 传入 `${DEEPSEEK_API_KEY}`。没有密钥时 `env` 是 `{}`：页面照样能打开，会话缺少模型凭据。
