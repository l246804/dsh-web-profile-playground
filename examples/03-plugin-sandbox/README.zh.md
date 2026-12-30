# 03 插件沙箱

<p><a href="./README.md">English</a> · 中文</p>

一个插件沙箱示例，演示预装打包好的插件安装包，以及在运行中的 Web 页面里安装插件。

共用前提和命令入口见[示例总览](../README.zh.md)。运行场景使用[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)，或执行 `node ../../dist/cli.mjs skill` 获取技能文件路径。

## 演示内容

`playground.config.ts` 定义两个目标。`withPlugin` 通过 `profile.packages` 预装打包好的 `dsh-playground-hello` 安装包；`baseline` 从空配置启动，用于本示例的手动安装与对比演示，不是通用必需配置。`plugin-installed` 场景只在 `withPlugin` 上运行，检查插件管理页把插件列为已安装且已启用。

## 文件与配置

- `plugin/`：一个极简的 DSH 组合包插件。`package.json` 声明 `dsh.manifestVersion` 和 `dsh.bundle.patch`，`cordis.patch.yml` 用 `insert` 加一行 `dsh-playground-hello`，`index.js` 是记录加载与卸载日志的最小 Cordis 插件。
- `scripts/pack-plugin.mjs`：用 `pnpm pack` 或 `PLAYGROUND_PACK_COMMAND` 指定的打包命令把 `plugin/` 打进 `vendor/`。脚本期望的安装包文件名、`plugin/package.json` 里的版本号和 `playground.config.ts` 里的 `packages` 路径都指向同一个文件 `vendor/dsh-playground-hello-0.1.0.tgz`；升级版本时这三处要一起改。
- `playground.config.ts`：定义 `baseline` 与 `withPlugin`，`withPlugin` 预装 `./vendor/dsh-playground-hello-0.1.0.tgz`。
- `scenarios/plugin-installed.ts`：id 为 `plugin-installed`，目标为 `withPlugin`；检查插件管理页把 `dsh-playground-hello` 列为已安装且已启用，再向会话提问插件是否已加载。

## 运行与验证

按[示例总览](../README.zh.md)完成共用构建后，在本目录执行。

1. 先打包插件。`profile.packages` 要求安装包文件已经存在：

   ```sh
   node scripts/pack-plugin.mjs
   ```

   完成标志：脚本退出码为 0，并打印 `pack-plugin: wrote .../vendor/dsh-playground-hello-0.1.0.tgz`。

2. 启动场景：

   ```sh
   node ../../dist/cli.mjs prepare --target withPlugin --scenario plugin-installed
   ```

   完成标志：`prepare` 退出码为 0，并打印 `worker <slug>: <url>`，`slug` 为 `withPlugin--plugin-installed`。

3. 按[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)驱动并验证场景。
   完成标志：每个 `rubric` 项都有结论和证据指针。

4. 停止工作实例：

   ```sh
   node ../../dist/cli.mjs stop --target withPlugin --scenario plugin-installed
   ```

   完成标志：`stop` 退出码为 0，并打印 `stopped <slug> (target <target>, scenario <scenario>)`。

要查看同一配置在不装插件时的表现，不带 `--scenario` 执行 `node ../../dist/cli.mjs prepare --target baseline`，再用 `node ../../dist/cli.mjs stop --target baseline` 停止。

生成的 `vendor/*.tgz` 和 `.dsh-playground/` 已写入本目录的 `.gitignore`。

## 在运行中的页面安装插件

工作实例镜像自带 `pnpm` 和 `git`，容器内的 `$DSH_HOME`、操作系统家目录和 `/dsh/tmp` 都是可写挂载，因此在 Web 插件管理页安装本地包不需要重启容器。

1. 不带 `--scenario` 启动 `baseline` 目标，从 `prepare` 输出中读取实例网址和 `dshHome` 的宿主机路径。
   完成标志：输出里有 `worker <slug>: <url>` 行和 `dshHome <path>` 行。
2. 把 `vendor/` 下打包好的安装包复制进该宿主机 `dshHome` 目录，它在容器内对应 `$DSH_HOME`。
   完成标志：安装包文件出现在该 `dshHome` 目录中。
3. 打开实例网址进入插件管理页，选择从本地包安装，填该安装包在容器内 `$DSH_HOME` 下的路径。
   完成标志：插件管理页把 `dsh-playground-hello` 列为已安装且已启用。
4. 在同一个页面上卸载插件，对比前后变化。
   完成标志：插件管理页不再列出该插件。

也可以用 `mounts` 把 `vendor/` 只读挂载到 `/dsh` 下新建的顶级目录，再从挂载路径安装。安装包放在 `$DSH_HOME` 或挂载目录里：`/tmp` 是 512 MB 的内存文件系统，容器重启后内容会丢失。`--reset` 会重新生成 `dshHome`，手动放进去的安装包需要在重置后重新复制。
