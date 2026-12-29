import { defineConfig } from "dsh-web-profile-playground";

import { targets } from "./targets.ts";

const containerCommand = (process.env.PLAYGROUND_CONTAINER_COMMAND ?? "docker")
  .split(/\s+/)
  .filter(Boolean);

const networkMode = process.env.PLAYGROUND_NETWORK_MODE === "host" ? "host" : "bridge";

export default defineConfig({
  runtime: { containerCommand, networkMode },
  targets,
  scenarios: ["./scenarios/*.ts"],
});
