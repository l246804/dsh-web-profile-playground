import { rmSync } from "node:fs";
import { join } from "node:path";

import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: ["src/index.ts", "src/cli.ts"],
    dts: true,
    sourcemap: true,
    plugins: [
      {
        name: "skip-bin-dts",
        writeBundle() {
          // src/cli.ts exports nothing; tsdown emits an empty cli.d.mts that has no consumer.
          rmSync(join(import.meta.dirname, "dist", "cli.d.mts"), { force: true });
        },
      },
    ],
  },
  staged: {
    "*": "vp check --fix",
  },
  test: {
    include: ["tests/**/*.test.ts"],
  },
  run: {
    tasks: {
      typecheck: {
        command: "tsc --noEmit -p tsconfig.json",
      },
      build: {
        command: "vp pack",
      },
    },
  },
  lint: {
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
  fmt: {
    ignorePatterns: ["**/*.md"],
  },
});
