const containerCommand = (process.env.PLAYGROUND_CONTAINER_COMMAND ?? "docker")
  .split(/\s+/)
  .filter(Boolean);

import { defineConfig } from "dsh-web-profile-playground";

export default defineConfig({
  runtime: { containerCommand },
  targets: {
    // No plugin package. Compare the same scenario here.
    baseline: {},
    // Install the tarball that scripts/pack-plugin.mjs produces.
    withPlugin: {
      profile: {
        packages: ["./vendor/dsh-playground-hello-0.1.0.tgz"],
      },
    },
  },
  scenarios: ["./scenarios/*.ts"],
});
