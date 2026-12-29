import { defineConfig } from "dsh-web-profile-playground";

import { containerCommand } from "./env.ts";
import { targets } from "./targets.ts";

export default defineConfig({
  runtime: { containerCommand },
  targets,
  scenarios: [],
});
