import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "dsh-web-profile-playground";

// Host-side .env: copy .env.example to .env and fill DEEPSEEK_API_KEY.
const envFile = fileURLToPath(new URL("./.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const containerCommand = (process.env.PLAYGROUND_CONTAINER_COMMAND ?? "docker")
  .split(/\s+/)
  .filter(Boolean);

// Keep the target usable without a key. The page opens; a session needs the key.
const apiKeyEnv: Record<string, string> = process.env.DEEPSEEK_API_KEY
  ? { DEEPSEEK_API_KEY: "${DEEPSEEK_API_KEY}" }
  : {};

export default defineConfig({
  runtime: { containerCommand },
  targets: {
    clean: {},
    seeded: {
      workspace: {
        files: {
          "README.md": [
            "# Manual preview workspace",
            "",
            "This file was seeded by examples/01-manual-preview.",
            "Ask the session what files are in this workspace.",
            "",
          ].join("\n"),
          "notes/todo.md": [
            "# Todo",
            "",
            "- [ ] Open the chat panel",
            "- [ ] Ask the session to read fixtures/hello.txt",
            "",
          ].join("\n"),
        },
        assets: {
          "fixtures/hello.txt": "./fixtures/hello.txt",
        },
      },
      dshHome: {
        files: {
          "AGENTS.md":
            "This DSH home ($DSH_HOME/AGENTS.md) was seeded by examples/01-manual-preview. Reply in the user's language.\n",
        },
      },
      home: {
        files: {
          ".profile": "# Seeded into the container OS home directory (~)\nexport TEAM_EXAMPLE=1\n",
        },
      },
      profile: {
        patch: [
          { id: "locale", name: "@deepseek-ai/dsh-client-locale", config: { preference: "zh" } },
          {
            id: "permission",
            name: "@deepseek-ai/dsh-permission-presets",
            config: {
              presets: { unattended: { sandbox: "workspace-write", approval: "never" } },
              defaultPreset: "unattended",
            },
          },
          // To try another model, add a row like this:
          // { id: "agent-default-model", name: "@deepseek-ai/dsh-agent-default-model",
          //   config: { provider: "deepseek-official", model: "deepseek-flash", reasoningEffort: "low" } }
        ],
      },
      env: apiKeyEnv,
    },
  },
  scenarios: [],
});
