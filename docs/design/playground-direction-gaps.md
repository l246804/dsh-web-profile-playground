# 设计稿缺口审查

审查对象：[playground-direction.md](./playground-direction.md)，2026-12-26。
下列问题按优先级排列。每条写明现在缺什么，以及实现前要回答的最小问题。

2026-12-26 追加：报告和分析归插件侧，core 没有 `report` 命令和 report.json 契约；
第 6、9、10 条里与此冲突的句子以 [playground-architecture.zh.md](./playground-architecture.zh.md) 为准。

## 1. 生命周期和状态

文档只给了 stage 名和命令名，没有 worker 的磁盘状态。要回答：worker 在盘上有什么
（root、home、workspace、url 文件、日志、state 文件）？`prepare`、`stop`、`list` 和
`--reset` 各改哪些状态？worker 已存在时是拒绝还是覆盖？崩溃残留和并发锁怎么办？
端口冲突谁处理？dsh-pstack 的 `worker.ts` 已有 `lockWorker`、`resetWorker`、
`listWorkers`，`prepare.ts` 会拒绝已存在的 worker。

## 2. 隔离和挂载

这是产品的核心承诺，但文档没有 container spec。要回答：哪些宿主目录进容器
（workspace、home、tmp），哪些永远不挂（仓库根、宿主 home、场景文件）？只读根文件系统、
`--cap-drop ALL`、`--no-new-privileges`、uid/gid、网络 host 还是 bridge、端口只绑定
127.0.0.1，这些沿用 dsh-pstack 的哪几条？支持哪些宿主平台？

## 3. 失败和恢复

未定义：`prepare` 中途失败清不清已启动的 worker？启动超时 120 秒后怎么办？上次崩溃留下的
容器如何识别和回收？端口被占、worker 被锁、`--reset` 被打断时，命令退到什么状态？
退出码和错误 JSON 长什么样？

## 4. 镜像和 DSH 的来源

文档从没说 worker 里的 DSH web profile 从哪来。镜像怎么构建、包含哪个 DSH 版本、
如何与宿主的 DSH 版本对齐？`doctor` 的 smoke test 假定镜像已存在，但谁构建
（`image build` 命令？）和检查它？仓库目前没有这个命令。

## 5. 对比目标

dsh-pstack 的 `variant`（native/adapted）和 environment 矩阵在通用设计里没有替代品。
插件作者的基本诉求是“同一场景，装了我的插件和不装各跑一遍”。要定一个有名有姓的
目标概念，并说明场景如何选择它。

## 6. 配置、命令和报告契约

`PlaygroundConfig`、`ResolvedPlaygroundConfig`、`Scenario`、`ScenarioStep` 被点名
但没写字段、类型和默认值。`--json` 没有每个命令的返回对象；退出码、stdout 与 stderr
的分工、错误载荷未定义。`report` 在命令表里没有定义，报告的文件格式和校验也没写。

## 7. 测试策略

Docker 依赖的工具怎么测没写：哪些测试在 `vp test` 里不依赖容器（纯函数、
`dockerRunArgs` 映射），哪些要显式开启，哪些契约测试钉住 config 和 CLI 的数据形状。
仓库目前只有一个 smoke test。

## 8. 从旧 playground 的迁移

没有清单：dsh-pstack/playground 的哪些文件搬、改名还是删（gap-lock、场景注册表、
variant/environment、results 索引、native 挂载），按什么顺序。

## 9. 模块边界

docs/architecture.md 还是五模块表，container 的职责仍写“Docker worker container setup”，
也没有 evidence、skill、report 的归属。stage 没有 owner，依赖方向没覆盖这些新概念。

## 10. 术语

worker、scenario、stage、contributor、seed、report、verifying agent 都没有定义。
report 同时是命令名和文档名，需要分清。仓库还没有 GLOSSARY.md。

---

## 推荐答案

### 1. 生命周期和状态

用 `runtime.stateDir`，默认 `.dsh-playground`，写进 `.gitignore`。下面分
`workers/<key>/state.json`、`web-url.txt`、`web.log`，以及 `sandbox/<key>/{home,workspace,tmp,xdg-runtime}`。
`key` 取 `sha256(projectRoot + scenarioId + targetId)` 的前 12 位，场景名不进挂载路径。
`state.json` 最少含 `version`、`key`、`scenario`、`target`、`status`（`preparing`、`running`、
`stopped`、`failed`）、`url`、`containerName`、`paths`、`createdAt`。

`prepare` 先拿锁，已有记录就拒绝并提示 `--reset`；带 `--reset` 先停再清，然后重新准备。
`stop` 停容器并把状态写 `stopped`，保留目录和证据。`list` 读 `state.json`。不自动回收，
只有 `--reset` 删文件。锁抄 dsh-pstack 的 `lockWorker`（node:sqlite 的
`BEGIN IMMEDIATE`，进程死掉自动释放）。端口交给容器运行时选（hostPort 0）再读回，不要
`workerPortBase`；给 `--port` 时被占就报错。

### 2. 隔离和挂载

沿用 dsh-pstack `containerSpec` 的边界：`--read-only` 根文件系统、`--init`、`--tmpfs
/tmp:rw,size=512m`、`--cap-drop ALL`、`--security-opt no-new-privileges`、Linux 上
`--user uid:gid`。挂载只有四类可写目录：`/dsh/home`、`/dsh/documents/deepseek-harness/default-workspace`、
`/dsh/tmp`、`/dsh/runtime`，加显式声明的只读资料。仓库根、宿主 home、场景和 rubric 源文件、
别的 worker 目录、stateDir 永远不挂。bridge 只 `127.0.0.1:hostPort:8080`，不要监听
`0.0.0.0`；网络模式取 `host` 或 `bridge`。宿主平台按 dsh-pstack 的 `doctor` 规则:
Linux 和 WSL2 支持，原生 Windows 拒绝。

### 3. 失败和恢复

所有状态写入先写临时文件再 rename。`prepare` 写 `preparing`，成功写 `running` 和 URL。
任一步失败：停掉已启动的容器，写 `failed` 和错误文本，保留日志，退出 1。启动超时沿用
120 秒。旧容器按确定性的 `containerName` 先 inspect，同一 worker 的残余容器先删；不能确认
就报错。端口冲突在写状态前拒绝。锁在命令退出时释放。退出码固定为 0 成功、1 配置或用法错、
2 环境前置失败、3 报告检查不通过。`--json` 只向 stdout 写一个对象：
成功 `{ok:true,data}`，失败 `{ok:false,error:{code,message,details?}}`，人读文字和日志写 stderr。

### 4. 镜像和 DSH 的来源

照 dsh-pstack:镜像标签 `dsh-playground:<dsh-version>-<arch>`，构建参数 `DSH_VERSION` 取自
宿主 `dsh --version`，`FROM node:24-slim` 后 `npm i -g @deepseek-ai/dsh@${DSH_VERSION}`，
entrypoint 用 `dsh web --port ... --host ... --no-open`。加一个 `dsh-playground image build`
命令，用 `runtime.containerCommand` 构建。`doctor` 查镜像存在、架构一致、镜像内
`dsh --version` 等于宿主版本，消息里给出构建命令。`prepare` 缺镜像时直接报同一句。
版本钉死，不漂浮。

### 5. 对比目标

用 `target` 取代旧 `variant` / `environment`。`playground.config.ts` 里
`targets: Record<string, Target>`；`Target` 只放种子覆盖，例如
`baseline: {}`、`withPlugin: { profile: { install: ["./dist"] } }`。场景写
`targets?: string[]`，省略表示全部 target。`prepare` 要 `--target`，结果路径带
`results/<scenario>/<target>/`。不再保留矩阵。

### 6. 配置、命令和报告契约

`PlaygroundConfig` 至少是 `{ runtime: { containerCommand: [string, ...string[]]; stateDir?;
networkMode? }, models, targets, scenarios }`，`ResolvedPlaygroundConfig` 是填充默认值并冻结的
版本。`Scenario` 是 `{ id, steps, rubric, workspace?, screenshot? , targets? }`；
`ScenarioStep` 是 `{ text, screenshot?: "before" | "after" | "both" }`。这些类型从
Standard Schema 推导，导出给 `defineConfig()`。`--json` 统一信封，命令的 `data` 各自有 type
和 snapshot。`report` 是插件侧可选，core 不定义 `report.json` 契约。

### 7. 测试策略

`vp test` 不依赖容器：config 解析、默认值、错误、`dockerRunArgs` 的纯映射、路径守卫、
state 状态机（临时目录）、`--json` snapshot，以及用一个假的 `containerCommand` 脚本测
CLI 端到端。`vp test:integration` 才用真实容器：doctor、build image、prepare 一个最小
fixture、访问 URL、stop。默认 CI 不跑集成。新功能先写能对用户可见行为断言的测试。

### 8. 从旧 playground 的迁移

保留：`container/spec.ts` 的 spec 到 argv、`config/provider.ts` 的 provider 计划、
`worker/workspace.ts` 的物料化、`worker/worker.ts` 的锁和重置、`home.ts` 的 patch 行生成。
丢弃：`variant` 和 `environment` 矩阵、gap-lock、coverage、results 索引、native 挂载、
pstack 的 settings 和 role 文件。重写：配置加载换 c12，CLI 换 citty。顺序是先类型和 config，
再 container、worker、scenario、截图规则、skill。

### 9. 模块边界

五模块表改成 `cli`、`config`、`scenario`、`container`、`worker`。`container` 的
职责写成“Docker 兼容 CLI 的 container spec 和 argv”，不写 Docker 专用。依赖方向:
cli 依赖 config、scenario、worker；worker 依赖 config、scenario、container。skill
和 evidence 是资产和命名约定，不是模块。stage 归 worker。report 属插件侧，不是模块。

### 10. 术语

新增根目录 GLOSSARY.md。`report` 是插件侧可选，core 不定义。
`target` 取代 `variant` 和 `environment`。`worker` 是隔离的 DSH web profile 实例。
`verifying agent` 是读场景、操作页面并判定的人或 agent。
