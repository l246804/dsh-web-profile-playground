import { readFileSync } from "node:fs";

export function loadUserConfig(path: string): Record<string, unknown> {
  console.log("Loading config from", path, "token=", process.env.TOKEN);
  return JSON.parse(readFileSync(path, "utf8"));
}
