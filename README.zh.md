<div align="center">

  <h1>dsh-web-profile-playground</h1>

  <p><strong>给每个 DeepSeek Harness 插件一块真正的试炼场。</strong></p>

  <p><a href="./README.md">English</a> · 中文</p>

  <p>
    <a href="https://www.npmjs.com/package/dsh-web-profile-playground"><img src="https://img.shields.io/npm/v/dsh-web-profile-playground?style=flat-square&colorA=080f12&colorB=1fa669" alt="npm version" /></a>
    <a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/dsh-%3E%3D0.4.0--alpha.1-1f6feb?style=flat-square" alt="dsh >=0.4.0-alpha.1" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/github/license/l246804/dsh-web-profile-playground?style=flat-square&colorA=080f12&colorB=1fa669" alt="license" /></a>
  </p>

  <p>
    <a href="#why-it-exists">✨ 为什么需要它</a> ·
    <a href="#how-it-works">🛠️ 如何工作</a> ·
    <a href="#development">🧑‍💻 开发</a>
  </p>

</div>

---

**dsh-web-profile-playground** 是面向 DeepSeek Harness 插件作者的非官方 Web Profile 验证场。它在隔离的 Docker worker 中启动真实的 DSH `web` profile，注入场景，再把 URL 交给负责验证的 agent，由它操作真实 Web UI，并依据真实会话证据作出判断。

<a id="why-it-exists"></a>

## ✨ 为什么需要它

手写的 HTML 选择器和 mock 页面，迟早会和真实产品对不上。布局会变，类名会改，流程会变多。这个验证场不做仿制品：它运行真实的 DSH `web` profile，并以真实会话证据作出判断，你验证的就是用户真正会得到的结果。

<a id="what-you-get"></a>

## 🧩 你能得到什么

- **真实，不是 mock。** 每次运行都在隔离的 Docker worker 中启动真实的 DSH `web` profile。
- **写场景，不写脚本。** 用自然语言步骤和评分标准（rubric）描述要检查的内容。
- **验证 agent 亲自上手。** 它拿到 URL，直接操作真实页面。
- **真实会话证据。** 每次运行都记录证据和判定结果。

<a id="how-it-works"></a>

## 🛠️ 如何工作

1. **准备隔离的 Docker worker。** 里面运行真实的 DSH `web` profile。
2. **写一个场景。** 用自然语言步骤和评分标准描述要检查的内容。
3. **让验证 agent 操作真实页面。** 它按拿到的 URL 驱动真实 Web UI。
4. **记录证据和判断。** 运行留下会话证据和最终判定。

<a id="development"></a>

## 🧑‍💻 开发

```sh
vp install   # 拉取后先执行
vp check
vp test
vp run build
```

规划中的架构见 [docs/architecture.md](./docs/architecture.md)。

> [!NOTE]
> 这是一个非官方社区项目，与 DeepSeek 没有关联。仓库目前只是初始仓库骨架，还没有 runner 实现。
