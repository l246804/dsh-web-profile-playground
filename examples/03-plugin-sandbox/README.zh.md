# 03 插件沙箱

<p><a href="./README.md">English</a> · 中文</p>

演示预装打包插件安装包，或从运行中的 Web 页面安装插件。共用前提和入口见[示例总览](../README.zh.md)；使用[验证技能](../../skills/dsh-web-profile-playground/SKILL.zh.md)，或执行 `node ../../dist/cli.mjs skill`。

## 演示内容

`withPlugin` 通过 `profile.packages` 预装 `vendor/dsh-playground-hello-0.1.0.tgz`。`baseline` 为空配置，用于手动安装和对比。`plugin-installed` 场景只在 `withPlugin` 上运行，检查插件管理页把插件列为已安装且已启用。

## 文件与配置

- `plugin/`：极简 DSH 组合包插件。`package.json` 声明 `dsh.manifestVersion` 和 `dsh.bundle.patch`；`cordis.patch.yml` 插入 `dsh-playground-hello`；`index.js` 记录加载和卸载。
- `scripts/pack-plugin.mjs`：运行 `pnpm pack` 或 `PLAYGROUND_PACK_COMMAND`。输出文件名、包版本和配置 `packages` 路径必须都是 `vendor/dsh-playground-hello-0.1.0.tgz`，修改时三处一起改。
- `playground.config.ts`：定义 `baseline` 和 `withPlugin`。
- `scenarios/plugin-installed.ts`：目标为 `withPlugin`，检查已安装且已启用，再向会话询问插件是否加载。

## 运行与验证

完成共用构建后在本目录执行：

```sh
node scripts/pack-plugin.mjs
# 打印 pack-plugin: wrote .../vendor/dsh-playground-hello-0.1.0.tgz
node ../../dist/cli.mjs prepare --target withPlugin --scenario plugin-installed
# slug 是 withPlugin--plugin-installed
node ../../dist/cli.mjs stop --target withPlugin --scenario plugin-installed
```

在 `prepare` 与 `stop` 之间使用验证技能。要预览未安装插件的环境，不带 `--scenario` 准备并停止 `baseline`：

```sh
node ../../dist/cli.mjs prepare --target baseline
node ../../dist/cli.mjs stop --target baseline
```

生成的 `vendor/*.tgz` 和 `.dsh-playground/` 已忽略。

## 从运行中的页面安装

镜像自带 `pnpm` 和 `git`；`$DSH_HOME`、操作系统家目录和 `/dsh/tmp` 都是可写挂载，因此页面安装插件不需重启。

1. 不带 `--scenario` 准备 `baseline`，记录实例网址和 `dshHome` 路径。
2. 把 `vendor/` 的安装包复制进该宿主机 `dshHome`，容器内对应 `$DSH_HOME`。
3. 在插件管理页选择本地包安装，填写 `$DSH_HOME` 下的路径。页面应列出已安装且已启用的 `dsh-playground-hello`。
4. 在同一页面卸载，列表中应不再有它。

可以用 `mounts` 把 `vendor/` 只读挂载到 `/dsh` 下新建顶级路径。安装包放在 `$DSH_HOME` 或挂载目录，因为 `/tmp` 是 512 MB 的 tmpfs，重启会清空。`--reset` 会重建 `dshHome`，手动放入的安装包需重新复制。
