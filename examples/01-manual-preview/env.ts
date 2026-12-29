import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Host-side .env: copy .env.example to .env and fill DEEPSEEK_API_KEY.
// Loaded here because apiKeyEnv below reads process.env when this module is evaluated.
const envFile = fileURLToPath(new URL("./.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

export const containerCommand = (process.env.PLAYGROUND_CONTAINER_COMMAND ?? "docker")
  .split(/\s+/)
  .filter(Boolean);

// Keep the target usable without a key. The page opens; a session needs the key.
export const apiKeyEnv: Record<string, string> = process.env.DEEPSEEK_API_KEY
  ? { DEEPSEEK_API_KEY: "${DEEPSEEK_API_KEY}" }
  : {};
