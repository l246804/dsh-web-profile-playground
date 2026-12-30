# 03 插件沙箱

<p><a href="./README.md">English</a> · 中文</p>

演示把自己的插件打包成 `.tgz` 安装包，通过 `profile.packages` 预装进目标，或者在运行中的 Web 页面里安装插件。

通用前置条件、`dsh-playground` 命令的替代写法以及开浏览器操作与取证的完整流程见[示例总览](../README.zh.md)和[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)（英文版 [SKILL.md](../../skills/dsh-web-profile-playground/SKILL.md)）。

## 文件

- `plugin/`：一个极简的真实 DSH 组合包（bundle）插件。`package.json` 声明 `dsh.manifestVersion` 和 `dsh.bundle.patch`，`cordis.patch.yml` 用 `insert` 加一行 `dsh-playground-hello`，`index.js` 是最小 Cordis 插件。
- `scripts/pack-plugin.mjs`：用 `pnpm pack`（或 `PLAYGROUND_PACK_COMMAND` 指定的命令，如 `npm`）把 `plugin/` 打成 `vendor/dsh-playground-hello-0.1.0.tgz`，用 `--pack-destination` 输出到 `vendor/`。
- `playground.config.ts`：`baseline: {}` 和 `withPlugin`（`profile.packages` 预装上面的安装包）。
- `scenarios/plugin-installed.ts`：`targets: ["withPlugin"]`，检查插件管理页列出 `dsh-playground-hello` 且已启用。

## 先打包再启动（`prepare`）

`profile.packages` 只收已存在的 `.tgz` 文件。在本目录先打包，再按[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)准备并验证：

```sh
node scripts/pack-plugin.mjs
dsh-playground prepare --target withPlugin --scenario plugin-installed --json
# 验证完成后停止：
dsh-playground stop --target withPlugin --scenario plugin-installed
```

对比不带插件的 `baseline`：用 `prepare --target baseline` 做手动预览（`plugin-installed` 的 `targets` 只允许 `withPlugin`）。

`vendor/*.tgz` 和 `.dsh-playground/` 已在本目录的 `.gitignore` 中忽略。

## 在运行中的页面安装插件

镜像在构建时已在容器内部通过 `npm install -g` 安装了 `pnpm`（仅容器内全局，与宿主机无关），并通过 `apt-get` 安装了 `git`。容器内 `DSH_HOME`、家目录和 `/dsh/tmp` 都是可写挂载，因此在 Web 插件管理页里给运行中的实例安装本地包不需要重启工作实例：

1. 起空环境：`dsh-playground prepare --target baseline --json`，拿到 `data.url` 和 `data.dshHome`。
2. 把 `vendor/dsh-playground-hello-0.1.0.tgz` 复制到宿主 `data.dshHome` 目录下（它在容器里对应 `$DSH_HOME`）。
3. 打开 `data.url` 的插件管理页，选择从本地包安装，填容器内路径 `$DSH_HOME/dsh-playground-hello-0.1.0.tgz`。
4. 卸载也在同一个页面操作。

也可以预先用 `mounts` 只读挂载一个目录（例如 `{ source: "./vendor", target: "/dsh/plugins" }`，然后在页面填 `/dsh/plugins/dsh-playground-hello-0.1.0.tgz`）。不要把包放在容器的 `/tmp`：它是内存临时文件系统（tmpfs），容器重启后就没了。注意 `prepare --reset` 会把旧工作实例整个目录归档，新工作实例的 `dshHome` 是重新生成的，需要重新复制。
