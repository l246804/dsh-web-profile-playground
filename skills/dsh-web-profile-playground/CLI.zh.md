# 命令行参考

本文件是 `dsh-web-profile-playground/SKILL.zh.md` 的按需参考。实际安装版本不同时，以命令的 `--help` 输出为准。

## 配置查找与格式

- 配置不在当前工作目录时，在子命令后传 `--config <path>`，除非项目现成的任务或脚本已经提供它。
- 选项直接写在子命令后面；多插一层 `--` 分隔符会被原样转给 `dsh-wpp` 并以 `USAGE` 报错。
- 不传 `--config` 时，CLI 只在当前工作目录查找 `playground.config`。
- 配置和场景按技能中的说明写成脚本模块；`CONFIG` 报错会列出支持的脚本扩展名。
- 校验会拒绝未知字段、非脚本后缀的场景匹配、重叠的 `files`/`assets` 目标路径、重复的挂载目标和未设置的 `${VAR}` 变量。
- 保留文件通过 `profile.patch` 和 `profile.packages` 管理，包括 `dshHome` 或 `profileHome` 下的 `cordis.patch.yml`，以及 `profileHome` 下的 `package.json`。

## 命令

| 命令 | 作用 |
| --- | --- |
| `dsh-wpp skill [--zh] [--json]` | 打印随包技能路径；`--zh` 选择 `SKILL.zh.md`。 |
| `dsh-wpp doctor [--config <path>] [--json]` | 检查 Node、容器命令行、宿主 `dsh`、镜像和配置种子。 |
| `dsh-wpp image build [--timeout <seconds>] [--config <path>] [--json]` | 按宿主 `dsh --version` 构建工作实例镜像。构建进度实时写到标准错误，带 `--json` 时也一样。默认 30 分钟后超时，可用 `--timeout <seconds>` 覆盖时限。 |
| `dsh-wpp list --config <path> [--json]` | 列出匹配的场景和工作实例及其状态、网址和宿主路径。 |
| `dsh-wpp prepare --target <name> [--scenario <id>] [--reuse] [--reset] [--port <n>] --config <path> [--json]` | 启动工作实例并返回标识、网址、宿主路径和警告。加 `--reuse` 时直接返回正在健康运行的手动实例原网址，不重启实例；同时传 `--reset` 时以 `--reset` 为准，并在 `warnings` 中加入警告。 |
| `dsh-wpp stop (--target <name> [--scenario <id>] \| --all) --config <path> [--json]` | 停止容器并保留磁盘文件。 |
| `dsh-wpp clean (--stopped \| --archived) --config <path> [--json]` | 删除已停止或失败的工作实例目录，或删除归档桶。 |

## JSON 和错误

带 `--json` 时标准输出为一行 JSON，`--help` 和 `--version` 仍为纯文本。

- 成功：`{ "ok": true, "command", "data" }`。
- 失败：`{ "ok": false, "command", "error": { "code", "message" } }`，可带 `data`。

| 错误码 | 退出码 | 处理 |
| --- | --- | --- |
| `USAGE` | 1 | 读取 `error.message`，调整参数或询问用户。 |
| `CONFIG` | 1 | 修复指定的配置、场景、状态文件或种子引用。 |
| `ENVIRONMENT` | 2 | 运行 `doctor --json` 并修复失败的环境检查。 |
| `START_FAILED` | 2 | 读取 `web.log` 和容器日志。 |
| `INTERNAL` | 1 | 报告 `error.message` 和标准错误堆栈。 |

运行 `dsh-wpp <subcommand> --help` 查看当前版本的确切参数和细节。下一步处理以已安装版本的 `error.message` 为准。
