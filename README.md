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

**dsh-web-profile-playground** is the unofficial web profile playground for DeepSeek Harness plugin authors. It prepares an isolated DSH `web` profile worker, seeds a scenario, and hands you or a verifying agent the URL. The playground does not judge; the scenario and your own skill do.

<a id="why-it-exists"></a>

## ✨ Why it exists

Hand-built HTML selectors and mock pages stop matching the real product. Layouts move, class names change, flows grow. This playground skips the imitation: it runs the real DSH `web` profile and judges real session evidence, so you validate what your users will actually get.

<a id="what-you-get"></a>

## 🧩 What you get

- **Real, not mocked.** Every worker runs the real DSH `web` profile from a pinned image.
- **Scenarios, not scripts.** Describe the check in natural-language steps with a rubric.
- **You or a verifying agent at the controls.** Either one gets the URL and operates the actual page.
- **Evidence stays on disk.** Session files stay in the worker home and can be read after the run.

<a id="how-it-works"></a>

## 🛠️ How it works

1. Run `dsh-playground doctor` and `dsh-playground image build` when the image is missing.
2. Write `playground.config.ts` and a scenario under `scenarios/`.
3. Run `dsh-playground prepare --target <name> --scenario <id> --json` for a scenario worker, or `prepare --target <name>` for a manual preview.
4. Read `scenarioFile`, drive the URL with your browser tool, then run `dsh-playground stop`.

<a id="development"></a>

## 🧑‍💻 Development

```sh
vp install   # after pulling
vp check
vp test
vp run build
```

See [docs/architecture.md](./docs/architecture.md) for the implementation map and [docs/design/playground-architecture.zh.md](./docs/design/playground-architecture.zh.md) for the design direction.

> [!NOTE]
> This is an unofficial community project, not affiliated with DeepSeek. The repository is in early v0 development.
