import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { afterEach, describe, expect, it } from "vite-plus/test";

import {
  ConfigError,
  defineConfig,
  loadPlaygroundConfig,
  parsePlaygroundConfig,
} from "../src/config.ts";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "playground-config-"));
  tempDirs.push(dir);
  return dir;
}

function thrownBy(fn: () => unknown): Error {
  try {
    fn();
  } catch (error) {
    return error as Error;
  }
  throw new Error("expected the call to throw");
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("parsePlaygroundConfig", () => {
  it("applies defaults and resolves stateDir against the config directory", () => {
    const config = parsePlaygroundConfig(
      { runtime: { containerCommand: ["docker"] }, targets: { baseline: {} } },
      "/repo/config/playground.config.ts",
    );

    expect(config.runtime.containerCommand).toEqual(["docker"]);
    expect(config.runtime.networkMode).toBe("bridge");
    expect(config.runtime.stateDir).toBe("/repo/config/.dsh-playground");
    expect(config.scenarios).toEqual([]);
    expect(config.configFile).toBe("/repo/config/playground.config.ts");
    expect(config.configDir).toBe("/repo/config");
  });

  it("resolves a relative stateDir against the config directory and keeps an absolute one", () => {
    const relative = parsePlaygroundConfig(
      { runtime: { containerCommand: ["docker"], stateDir: "state" }, targets: {} },
      "/repo/config/playground.config.ts",
    );
    const absolute = parsePlaygroundConfig(
      { runtime: { containerCommand: ["docker"], stateDir: "/var/playground-state" }, targets: {} },
      "/repo/config/playground.config.ts",
    );

    expect(relative.runtime.stateDir).toBe("/repo/config/state");
    expect(absolute.runtime.stateDir).toBe("/var/playground-state");
  });

  it("accepts host networking, scenario globs and target profile seeds", () => {
    const patch = [{ id: "agent-default-model", config: { model: "x" } }];
    const config = parsePlaygroundConfig(
      {
        runtime: { containerCommand: ["nerdctl", "--namespace", "dsh"], networkMode: "host" },
        targets: {
          baseline: {},
          withPlugin: { profile: { packages: ["./dist/plugin.tgz"], patch } },
        },
        scenarios: ["scenarios/*.ts"],
      },
      "/repo/playground.config.ts",
    );

    expect(config.runtime.containerCommand).toEqual(["nerdctl", "--namespace", "dsh"]);
    expect(config.runtime.networkMode).toBe("host");
    expect(config.targets).toEqual({
      baseline: {},
      withPlugin: { profile: { packages: ["./dist/plugin.tgz"], patch } },
    });
    expect(config.scenarios).toEqual(["scenarios/*.ts"]);
  });

  it("requires runtime.containerCommand with no default", () => {
    for (const runtime of [{}, { containerCommand: [] }, { containerCommand: [""] }]) {
      const error = thrownBy(() =>
        parsePlaygroundConfig({ runtime, targets: {} }, "/repo/playground.config.ts"),
      );
      expect(error).toBeInstanceOf(ConfigError);
      expect(error.message).toContain("containerCommand");
    }
  });

  it("rejects an unknown networkMode and a missing targets map", () => {
    const networkError = thrownBy(() =>
      parsePlaygroundConfig(
        { runtime: { containerCommand: ["docker"], networkMode: "nat" }, targets: {} },
        "/repo/playground.config.ts",
      ),
    );
    expect(networkError).toBeInstanceOf(ConfigError);
    expect(networkError.message).toContain("networkMode");

    const targetsError = thrownBy(() =>
      parsePlaygroundConfig(
        { runtime: { containerCommand: ["docker"] } },
        "/repo/playground.config.ts",
      ),
    );
    expect(targetsError).toBeInstanceOf(ConfigError);
    expect(targetsError.message).toContain("targets");
  });

  it("does not produce a models block", () => {
    const config = parsePlaygroundConfig(
      { runtime: { containerCommand: ["docker"] }, targets: {} },
      "/repo/playground.config.ts",
    );
    expect("models" in config).toBe(false);
  });

  it("defineConfig returns the given config object", () => {
    const input = { runtime: { containerCommand: ["docker"] }, targets: { baseline: {} } };
    expect(defineConfig(input)).toBe(input);
  });
});

describe("loadPlaygroundConfig", () => {
  it("loads playground.config.mjs from cwd and returns absolute config paths", async () => {
    const dir = makeTempDir();
    writeFileSync(
      join(dir, "playground.config.mjs"),
      `export default {
        runtime: { containerCommand: ["docker"], stateDir: "state" },
        targets: { baseline: {}, withPlugin: { profile: { packages: ["./plugin.tgz"] } } },
        scenarios: ["scenarios/*.ts"],
      };\n`,
    );

    const config = await loadPlaygroundConfig({ cwd: dir });

    expect(config.configFile).toBe(resolve(dir, "playground.config.mjs"));
    expect(config.configDir).toBe(dir);
    expect(config.runtime.stateDir).toBe(join(dir, "state"));
    expect(config.runtime.networkMode).toBe("bridge");
    expect(config.targets.withPlugin?.profile?.packages).toEqual(["./plugin.tgz"]);
    expect(config.scenarios).toEqual(["scenarios/*.ts"]);
  });

  it("resolves configFile relative to cwd and stateDir relative to that file's directory", async () => {
    const dir = makeTempDir();
    const configDir = join(dir, "configs");
    mkdirSync(configDir);
    writeFileSync(
      join(configDir, "custom.config.mjs"),
      `export default { runtime: { containerCommand: ["podman"], stateDir: "state" }, targets: {} };\n`,
    );

    const config = await loadPlaygroundConfig({
      cwd: dir,
      configFile: "configs/custom.config.mjs",
    });

    expect(config.configDir).toBe(configDir);
    expect(config.configFile).toBe(join(configDir, "custom.config.mjs"));
    expect(config.runtime.stateDir).toBe(join(configDir, "state"));
  });

  it("rejects a missing config file with ConfigError", async () => {
    const dir = makeTempDir();
    await expect(loadPlaygroundConfig({ cwd: dir })).rejects.toBeInstanceOf(ConfigError);
  });

  it("rejects an invalid config file with ConfigError naming the field", async () => {
    const dir = makeTempDir();
    writeFileSync(
      join(dir, "playground.config.mjs"),
      `export default { runtime: {}, targets: {} };\n`,
    );

    await expect(loadPlaygroundConfig({ cwd: dir })).rejects.toThrow(/containerCommand/);
  });

  it("ignores a playground block in package.json", async () => {
    const dir = makeTempDir();
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({
        name: "fixture",
        playground: { runtime: { containerCommand: ["docker"] }, targets: {} },
      }),
    );

    await expect(loadPlaygroundConfig({ cwd: dir })).rejects.toBeInstanceOf(ConfigError);
  });

  it("loads values from .env", async () => {
    const dir = makeTempDir();
    writeFileSync(join(dir, ".env"), "PLAYGROUND_TEST_CONTAINER=podman\n");
    writeFileSync(
      join(dir, "playground.config.mjs"),
      `export default { runtime: { containerCommand: [process.env.PLAYGROUND_TEST_CONTAINER] }, targets: {} };\n`,
    );

    try {
      const config = await loadPlaygroundConfig({ cwd: dir });
      expect(config.runtime.containerCommand).toEqual(["podman"]);
    } finally {
      delete process.env.PLAYGROUND_TEST_CONTAINER;
    }
  });
});
