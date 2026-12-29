# 03 plugin sandbox

演练场装开发插件。两类用法：

1. 把自己的插件打成 tarball，在 target 的 `profile.packages` 里预装，比较 `baseline` 和 `withPlugin` 两个 target。
2. 用 manual preview 起一个空演练场，人在 Web UI 的插件管理页或设置里运行中安装、卸载开发插件。

## 文件

- `plugin/`：一个极简但真实的 DSH 示例插件源码。`package.json` 声明 `dsh.manifestVersion` 和 `dsh.bundle.patch`，`cordis.patch.yml` 用 `insert` 加一行 `dsh-playground-hello`，`index.js` 是最小的 Cordis plugin。
- `scripts/pack-plugin.mjs`：用 `pnpm pack`（或 `PLAYGROUND_PACK_COMMAND` 指定的命令）把 `plugin/` 打成 `vendor/dsh-playground-hello-0.1.0.tgz`。
- `playground.config.ts`：`baseline: {}` 和 `withPlugin`（`profile.packages: ["./vendor/dsh-playground-hello-0.1.0.tgz"]`）。
- `scenarios/plugin-installed.ts`：检查插件管理页列出 `dsh-playground-hello`。

## 先打包再 prepare

`profile.packages` 只收已经存在的 tarball 文件，路径相对 `playground.config.ts`。所以在本目录先执行：

```sh
node scripts/pack-plugin.mjs
dsh-playground doctor
dsh-playground prepare --target withPlugin --scenario plugin-installed --json
dsh-playground prepare --target baseline
```

没有链接包时用 `node ../../dist/cli.mjs` 代替 `dsh-playground`（先在仓库根执行 `vp install && vp run build`）。

`vendor/*.tgz` 和 `.dsh-playground/` 已在本目录的 `.gitignore` 里忽略。

## 运行中安装插件

镜像 tag 由宿主 `dsh --version` 自动决定，镜像内内置了 pnpm（用于插件管理）和 git（pnpm 用 corepack 预缓存，只读根文件系统里也能跑）。所以不需要重启 worker，直接在页面的插件管理页或设置里装本地包：

1. `dsh-playground prepare --target baseline --json` 起一个空演练场，拿到 `data.url`、`data.home`、`data.dshHome`。
2. 把 `vendor/dsh-playground-hello-0.1.0.tgz` 复制到该 worker 的 `dshHome` 目录。宿主路径就是 `prepare --json` 返回的 `data.dshHome`，对应容器里的 `$DSH_HOME`。
3. 在 Web UI 的插件管理页选择从本地包安装，填容器内路径 `$DSH_HOME/dsh-playground-hello-0.1.0.tgz`。
4. 卸载也在同一个页面做。

放 `$DSH_HOME`（也就是 worker 的 `dshHome` 目录，宿主路径见 `data.dshHome`）的包在容器重启后还在；预先用 `mounts` 只读挂一个目录（例如 `{ source: "./vendor", target: "/dsh/plugins" }`，然后填 `/dsh/plugins/dsh-playground-hello-0.1.0.tgz`）也稳。不要放 `/tmp`：它是容器的 tmpfs，容器停了就没了。`prepare --reset` 会把旧的 worker 目录挪到 `.dsh-playground/archive/`，新 worker 的 `dshHome` 是空的，要再复制一次。

## 两个 target 的对比

`baseline` 不装包；`withPlugin` 的 `profile.packages` 预装 tarball。两个 target 使用同一个 config、同一段 scenario，只是 target 不同；`scenario.targets` 写了 `["withPlugin"]`，需要看 `baseline` 时用 manual preview。
