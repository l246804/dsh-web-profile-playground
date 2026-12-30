# 03 插件沙箱

<p><a href="./README.md">English</a> · 中文</p>

演示把自己的插件打包成 `.tgz` 安装包并通过 `profile.packages` 预装进目标，另外演示如何在运行中的 Web 页面里安装插件。

共用前提、命令入口以及页面操作与取证的流程见[示例总览](../README.zh.md)和随包[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)。

## 文件

- `plugin/`：一个极简的 DSH 组合包插件，用于插件沙箱示例。`package.json` 声明 `dsh.manifestVersion` 和 `dsh.bundle.patch`，`cordis.patch.yml` 用 `insert` 加一行 `dsh-playground-hello`，`index.js` 是最小 Cordis 插件。
- `scripts/pack-plugin.mjs`：使用 `pnpm pack` 或 `PLAYGROUND_PACK_COMMAND` 指定的打包命令把 `plugin/` 打进 `vendor/`。脚本期望的安装包文件名、`plugin/package.json` 里的版本号和 `playground.config.ts` 里的 `packages` 路径都绑定在同一个文件名上，升级插件版本时这三处要一起改。
- `playground.config.ts`：定义 `baseline`（空配置）和 `withPlugin`，后者通过 `profile.packages` 预装上面打包出的安装包。
- `scenarios/plugin-installed.ts`：把 `targets` 限定为 `withPlugin`，检查插件管理页把 `dsh-playground-hello` 列为已安装且已启用。

## 先打包再启动

`profile.packages` 要求插件安装包文件已经存在。先在本目录打包插件，再用仓库内构建好的命令行工具启动实例，并按[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)驱动与验证：

```sh
node scripts/pack-plugin.mjs
node ../../dist/cli.mjs prepare --target withPlugin --scenario plugin-installed
```

如果是在已安装本包为开发依赖的其他项目中运行，把 `node ../../dist/cli.mjs` 换成 `pnpm exec dsh-wpp`。要对比不装插件的 `baseline` 目标，不带 `--scenario` 执行 `prepare --target baseline` 做手动预览即可。用完后用 `stop` 停止工作实例。生成的 `vendor/*.tgz` 和 `.dsh-playground/` 已写入本目录的 `.gitignore`。

## 在运行中的页面安装插件

工作实例镜像自带 `pnpm` 和 `git`，容器内的 `$DSH_HOME`、家目录和 `/dsh/tmp` 都是可写挂载，因此在 Web 插件管理页给运行中的工作实例安装本地包不需要重启实例：

1. 不带 `--scenario` 启动 `baseline` 目标，从命令行输出中获取实例网址和 `dshHome` 的宿主目录。
2. 把 `vendor/` 下打包好的插件 `.tgz` 复制进这个宿主机 `dshHome` 目录。它在容器里对应 `$DSH_HOME`。
3. 打开实例网址进入插件管理页，选择从本地包安装，填该安装包在容器内 `$DSH_HOME` 下的路径。
4. 在同一个页面上卸载它，对比前后变化。

也可以预先用 `mounts` 把 `vendor/` 只读挂载到 `/dsh` 下一个新的顶级目录，再从挂载路径安装。不要把安装包放进容器的 `/tmp`，它是内存文件系统，容器重启后内容会丢失。注意用 `--reset` 重建工作实例会重新生成 `dshHome` 目录，手动复制到旧目录里的安装包需要重新复制到新实例中。
