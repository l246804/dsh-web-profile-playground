import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Host-side .env: copy .env.example to .env and fill DEEPSEEK_API_KEY.
const envFile = fileURLToPath(new URL("./.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const containerCommand = (process.env.PLAYGROUND_CONTAINER_COMMAND ?? "docker")
  .split(/\s+/)
  .filter(Boolean);

const pstackSettings = `${JSON.stringify({ version: 1, potetoDefault: true }, null, 2)}\n`;

const pstackModels = `${JSON.stringify(
  {
    version: 2,
    roles: {
      "swarm workers": [
        { kind: "route", provider: "deepseek-official", model: "deepseek-flash", effort: "low" },
      ],
      "bug-fix": [
        { kind: "route", provider: "deepseek-official", model: "deepseek-flash", effort: "low" },
      ],
    },
  },
  null,
  2,
)}\n`;

// The native pstack skill tree is a read-only mount plus the same
// dsh-skill-filesystem insertion row the old playground wrote into its patch.
const nativeSkillPatch = {
  insert: [
    {
      id: "pstack-native-skills",
      name: "@deepseek-ai/dsh-skill-filesystem",
      config: {
        providerName: "pstack-native",
        includeDefaultRoots: false,
        watch: false,
        bundledSkillDir: "/dsh/native/skills",
      },
    },
  ],
};

const unattendedPatch = [
  {
    id: "agent-default-model",
    name: "@deepseek-ai/dsh-agent-default-model",
    config: { provider: "deepseek-official", model: "deepseek-flash", reasoningEffort: "low" },
  },
  { id: "approval", name: "@deepseek-ai/dsh-user-approval", config: { policy: "never" } },
  {
    id: "permission",
    name: "@deepseek-ai/dsh-permission-presets",
    config: {
      presets: { unattended: { sandbox: "workspace-write", approval: "never" } },
      defaultPreset: "unattended",
    },
  },
  // For a host-local model gateway (for example http://127.0.0.1:8317/v1), add:
  // { id: "llm-pi-ai", name: "@deepseek-ai/dsh-llm-pi-ai",
  //   config: { providers: { "local-gateway": { apiKeyEnv: "LOCAL_GATEWAY_API_KEY",
  //     api: "openai-completions", baseURL: "http://host.docker.internal:8317/v1",
  //     models: [{ id: "local-model" }] } } } }
  // In the default bridge network the container's 127.0.0.1 is the container
  // itself, so the host is host.docker.internal. With networkMode: "host", the
  // plain 127.0.0.1 URL works.
];

/** @type {import("../../src/config.ts").PlaygroundConfig} */
export default {
  runtime: { containerCommand },
  targets: {
    bare: {},
    native: {
      mounts: [{ source: "./native/pstack", target: "/dsh/native" }],
      profile: { patch: [nativeSkillPatch] },
      home: {
        files: {
          "AGENTS.md": "This DSH home mounts the pstack native skill tree at /dsh/native/skills.\n",
        },
      },
    },
    withPlugin: {
      profile: {
        packages: ["./vendor/dsh-pstack.tgz"],
        patch: unattendedPatch,
      },
      env: { DEEPSEEK_API_KEY: "${DEEPSEEK_API_KEY}" },
      home: {
        files: {
          "pstack/settings.json": pstackSettings,
          "pstack/models.json": pstackModels,
          "AGENTS.md": "This worker runs the dsh-pstack bundle with potetoDefault on.\n",
        },
      },
    },
  },
  scenarios: ["./scenarios/*.ts"],
};
