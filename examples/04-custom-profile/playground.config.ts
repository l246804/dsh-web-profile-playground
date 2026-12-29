import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, js } from "dsh-web-profile-playground";

// Optional host-side .env so you can put DEEPSEEK_API_KEY there without exporting it.
const envFile = fileURLToPath(new URL("./.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const containerCommand = (process.env.PLAYGROUND_CONTAINER_COMMAND ?? "docker")
  .split(/\s+/)
  .filter(Boolean);

// Optional model rows for a local gateway on the host (bridge mode uses host.docker.internal).
const modelPatch = process.env.PLAYGROUND_MODEL_PROVIDER
  ? [
      {
        id: "agent-default-model",
        name: "@deepseek-ai/dsh-agent-default-model",
        config: {
          provider: process.env.PLAYGROUND_MODEL_PROVIDER,
          model: process.env.PLAYGROUND_MODEL_ID ?? "deepseek-flash",
          ...(process.env.PLAYGROUND_MODEL_EFFORT
            ? { reasoningEffort: process.env.PLAYGROUND_MODEL_EFFORT }
            : {}),
        },
      },
    ]
  : [
      {
        id: "agent-default-model",
        name: "@deepseek-ai/dsh-agent-default-model",
        config: { provider: "deepseek-official", model: "deepseek-flash", reasoningEffort: "low" },
      },
    ];

const unattendedApproval = [
  { id: "approval", name: "@deepseek-ai/dsh-user-approval", config: { policy: "never" } },
  {
    id: "permission",
    name: "@deepseek-ai/dsh-permission-presets",
    config: {
      presets: { unattended: { sandbox: "workspace-write", approval: "never" } },
      defaultPreset: "unattended",
    },
  },
];

const apiKeyEnv: Record<string, string> = process.env.DEEPSEEK_API_KEY
  ? { DEEPSEEK_API_KEY: "${DEEPSEEK_API_KEY}" }
  : {};

// A custom preset assembled from ordinary DSH plugin rows. Compare this with the
// stock "standard" preset in presets of dsh-web-app:
//   preset id, persona, filesystem/bash tools, a preset-scoped skill root, and
//   the review-policy skill mounted read-only from ./team-skills at /dsh/team-skills.
const teamReviewerPresetRow = {
  insert: [
    {
      id: "preset-team-reviewer",
      name: "@deepseek-ai/dsh-agent-preset",
      config: {
        id: "team-reviewer",
        name: "Team Reviewer",
        description: "Core Platform review assistant with team policy and review_checklist tool",
        order: 0,
        plugins: [
          {
            id: "persona",
            name: "@deepseek-ai/dsh-persona",
            config: {
              prefix:
                "You are the Core Platform security and code review assistant. Always load your team policy skill and call the review_checklist tool before reviewing code. Prefix findings with severity labels P0, P1 or P2.",
            },
          },
          {
            id: "agent-instructions",
            name: "@deepseek-ai/dsh-agent-instructions",
            config: { maxBytes: 65536 },
          },
          { id: "tool-fs", name: "@deepseek-ai/dsh-tool-fs" },
          {
            id: "team-skill-filesystem",
            name: "@deepseek-ai/dsh-skill-filesystem",
            config: {
              providerName: "team-reviewer-skills",
              includeDefaultRoots: false,
              watch: false,
              customSkillDirs: ["/dsh/team-skills"],
            },
          },
          { id: "tool-skill", name: "@deepseek-ai/dsh-tool-skill" },
        ],
      },
    },
  ],
};

export default defineConfig({
  runtime: {
    containerCommand,
    networkMode: process.env.PLAYGROUND_NETWORK_MODE === "host" ? "host" : "bridge",
  },
  targets: {
    baseline: {
      env: apiKeyEnv,
      profile: { patch: [...modelPatch, ...unattendedApproval] },
    },
    teamReviewer: {
      mounts: [{ source: "./team-skills", target: "/dsh/team-skills", readonly: true }],
      env: apiKeyEnv,
      home: {
        files: {
          "AGENTS.md": [
            "# Core Platform workspace rules",
            "",
            "This home was customized by examples/04-custom-profile.",
            "Default preset: team-reviewer. Review policy skill: review-policy.",
            "",
          ].join("\n"),
        },
      },
      profile: {
        packages: ["./vendor/team-review-toolkit-1.0.0.tgz"],
        patch: [
          ...modelPatch,
          ...unattendedApproval,
          teamReviewerPresetRow,
          {
            id: "agent-preset-registry",
            name: "@deepseek-ai/dsh-agent-preset-registry",
            config: { default: "team-reviewer" },
          },
        ],
      },
    },
    // A cross-platform variant showing js() expressions evaluated by DSH at mount time.
    crossPlatform: {
      profile: {
        patch: [
          {
            id: "tool-bash",
            name: "@deepseek-ai/dsh-tool-bash",
            disabled: js`process.platform === "win32"`,
          },
        ],
      },
    },
  },
  scenarios: ["./scenarios/*.ts"],
});
