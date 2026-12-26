<div align="center">

  <h1>dsh-web-profile-playground</h1>

  <p><strong>Give every DeepSeek Harness plugin a real proving ground.</strong></p>

  <p>English · <a href="./README.zh.md">中文</a></p>

  <p>
    <a href="https://www.npmjs.com/package/dsh-web-profile-playground"><img src="https://img.shields.io/npm/v/dsh-web-profile-playground?style=flat-square&colorA=080f12&colorB=1fa669" alt="npm version" /></a>
    <a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/dsh-%3E%3D0.4.0--alpha.1-1f6feb?style=flat-square" alt="dsh >=0.4.0-alpha.1" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/github/license/l246804/dsh-web-profile-playground?style=flat-square&colorA=080f12&colorB=1fa669" alt="license" /></a>
  </p>

  <p>
    <a href="#why-it-exists">✨ Why it exists</a> ·
    <a href="#how-it-works">🛠️ How it works</a> ·
    <a href="#development">🧑‍💻 Development</a>
  </p>

</div>

---

**dsh-web-profile-playground** is the unofficial web profile validation playground for DeepSeek Harness plugin authors. It boots the real DSH `web` profile in an isolated Docker worker, seeds a scenario, and hands a verifying agent the URL to drive the real Web UI and judge real session evidence.

<a id="why-it-exists"></a>

## ✨ Why it exists

Hand-built HTML selectors and mock pages stop matching the real product. Layouts move, class names change, flows grow. This playground skips the imitation: it runs the real DSH `web` profile and judges real session evidence, so you validate what your users will actually get.

<a id="what-you-get"></a>

## 🧩 What you get

- **Real, not mocked.** Every run starts the real DSH `web` profile in an isolated Docker worker.
- **Scenarios, not scripts.** Describe the check in natural-language steps with a rubric.
- **A verifying agent at the controls.** It gets the URL and operates the actual page.
- **Real session evidence.** Every run records the evidence and the judgement.

<a id="how-it-works"></a>

## 🛠️ How it works

1. **Prepare an isolated Docker worker.** It runs the real DSH `web` profile.
2. **Write a scenario.** Natural-language steps and a rubric describe the check.
3. **Let a verifying agent operate the actual page.** It drives the real Web UI from the URL it was handed.
4. **Record the evidence and judgement.** The run keeps the session evidence and the verdict.

<a id="development"></a>

## 🧑‍💻 Development

```sh
vp install   # after pulling
vp check
vp test
vp run build
```

See [docs/architecture.md](./docs/architecture.md) for the planned architecture.

> [!NOTE]
> This is an unofficial community project, not affiliated with DeepSeek. The repository is currently an initial repository skeleton, with no runner implementation yet.
