# Web profile playground

一个准备隔离 DSH Web profile worker 的演练场，供插件作者按场景演练。

## Language

**Playground**:
准备隔离 DSH Web profile worker 的 npm CLI 包和文档。它不判定，不是 DSH 插件，也不指某一个 worker。
_Avoid_: 验证场, runner, harness

**Scenario**:
一项命名检查，由 steps、rubric 和可选的 setup 组成。
_Avoid_: case, test

**Target**:
一次场景运行所用的命名初始状态，例如插件安装前后的两个 target。
_Avoid_: variant, environment

**Worker**:
一个 scenario 在一个 target 下的隔离 DSH web profile 实例，有自己的 home、workspace 和 URL。
_Avoid_: sandbox, container

**Verifying agent**:
读场景、操作页面并判定证据的人或 agent。

**Report**:
插件侧可选的验证结果文件。格式和使用方式由插件自己决定，core 不定义。

**Manual preview**:
不带 scenario 的 prepare，只用 target 的 seed 起 worker 并打印 URL，供人自己操作。

**Seed**:
worker 启动前写入的初始文件和 DSH profile 配置。
