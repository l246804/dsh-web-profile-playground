import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "dsh-web-profile-playground";

import { targets } from "./targets.ts";

// Host-side .env: copy .env.example to .env and fill DEEPSEEK_API_KEY.
const envFile = fileURLToPath(new URL("./.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const containerCommand = (process.env.PLAYGROUND_CONTAINER_COMMAND ?? "docker")
  .split(/\s+/)
  .filter(Boolean);

export default defineConfig({
  runtime: { containerCommand },
  targets,
  scenarios: ["./scenarios/*.ts"],
});
