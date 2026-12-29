import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { PatchRow } from "dsh-web-profile-playground";

// Optional host-side .env so you can put DEEPSEEK_API_KEY there without exporting it.
const envFile = fileURLToPath(new URL("./.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

// Optional model rows for a local gateway on the host (bridge mode uses host.docker.internal).
export const modelPatch: PatchRow[] = process.env.PLAYGROUND_MODEL_PROVIDER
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

export const envForModel: Record<string, string> = process.env.DEEPSEEK_API_KEY
  ? { DEEPSEEK_API_KEY: "${DEEPSEEK_API_KEY}" }
  : {};
