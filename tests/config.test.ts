import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { afterEach, describe, expect, it } from "vite-plus/test";

import {
  SCRIPT_EXTENSIONS,
  defineConfig,
  loadPlaygroundConfig,
  parsePlaygroundConfig,
} from "../src/config.ts";
import { ConfigError } from "../src/errors.ts";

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
    expect(config.runtime.publicHost).toBe("127.0.0.1");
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

  it("accepts a custom publicHost IPv4 address and rejects anything that is not a bare host", () => {
    const config = parsePlaygroundConfig(
      {
        runtime: { containerCommand: ["docker"], publicHost: "192.168.9.100" },
        targets: {},
      },
      "/repo/playground.config.ts",
    );
    expect(config.runtime.publicHost).toBe("192.168.9.100");
    expect(
      parsePlaygroundConfig(
        { runtime: { containerCommand: ["docker"], publicHost: "devbox.local" }, targets: {} },
        "/repo/playground.config.ts",
      ).runtime.publicHost,
    ).toBe("devbox.local");

    for (const publicHost of [
      "",
      "http://192.168.9.100",
      "192.168.9.100:8080",
      "192.168.9.100/",
      "192.168.9.100?x",
      "192.168.9.100#x",
      "user@192.168.9.100",
      "192.168.9.100 ",
      "::1",
      "[::1]",
    ]) {
      const error = thrownBy(() =>
        parsePlaygroundConfig(
          { runtime: { containerCommand: ["docker"], publicHost }, targets: {} },
          "/repo/playground.config.ts",
        ),
      );
      expect(error).toBeInstanceOf(ConfigError);
      expect(error.message).toContain("publicHost");
    }
  });

  it("exports the script module extensions it loads", () => {
    expect([...SCRIPT_EXTENSIONS]).toEqual([".js", ".mjs", ".cjs", ".ts", ".mts", ".cts"]);
  });

  it("rejects an extends key now that config extends is disabled", () => {
    const error = thrownBy(() =>
      parsePlaygroundConfig(
        {
          runtime: { containerCommand: ["docker"] },
          targets: {},
          extends: "./base.config.ts",
        },
        "/repo/playground.config.ts",
      ),
    );
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.message).toContain("extends");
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

  it("defineConfig rejects misspelled or unknown top-level keys at compile time", () => {
    defineConfig({
      runtime: { containerCommand: ["docker"] },
      targets: { baseline: {} },
      // @ts-expect-error unknown top-level keys must not compile
      scenarious: [],
    });
    // @ts-expect-error runtime requires containerCommand
    defineConfig({ runtime: {}, targets: {} });
  });

  it("loadPlaygroundConfig loads a config importing defineConfig from the package name", async () => {
    const dir = mkdtempSync(join(process.cwd(), ".playground-cfg-selfref-"));
    tempDirs.push(dir);
    const file = join(dir, "playground.config.ts");
    writeFileSync(
      file,
      [
        'import { defineConfig } from "dsh-web-profile-playground";',
        "export default defineConfig({",
        '  runtime: { containerCommand: ["docker"] },',
        "  targets: { baseline: {} },",
        "});",
        "",
      ].join("\n"),
    );
    const loaded = await loadPlaygroundConfig({ cwd: dir, configFile: file });
    expect(loaded.targets.baseline).toEqual({});
    expect(loaded.runtime.stateDir).toBe(join(dir, ".dsh-playground"));
  });

  it("rejects a misspelled target field with its path", () => {
    const error = thrownBy(() =>
      parsePlaygroundConfig(
        {
          runtime: { containerCommand: ["docker"] },
          targets: { baseline: { profile: { package: ["./plugin.tgz"] } } },
        },
        "/repo/playground.config.ts",
      ),
    );
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.message).toContain("targets.baseline.profile.package");
  });

  it("rejects an unknown target field with its path", () => {
    const error = thrownBy(() =>
      parsePlaygroundConfig(
        { runtime: { containerCommand: ["docker"] }, targets: { baseline: { workspaceX: {} } } },
        "/repo/playground.config.ts",
      ),
    );
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.message).toContain("targets.baseline.workspaceX");
  });

  it("rejects a non-object patch row", () => {
    const error = thrownBy(() =>
      parsePlaygroundConfig(
        {
          runtime: { containerCommand: ["docker"] },
          targets: { baseline: { profile: { patch: [42] } } },
        },
        "/repo/playground.config.ts",
      ),
    );
    expect(error).toBeInstanceOf(ConfigError);
    expect(error.message).toContain("targets.baseline.profile.patch.0");
  });

  it("accepts the full seed field set on a target", () => {
    const config = parsePlaygroundConfig(
      {
        runtime: { containerCommand: ["docker"] },
        targets: {
          baseline: {
            profile: { packages: ["./plugin.tgz"], patch: [{ id: "llm-deepseek" }] },
            workspace: {
              files: { "notes.md": "hello" },
              assets: { "logo.png": { source: "./logo.png", readonly: true } },
            },
            home: { files: { ".env": "DEEPSEEK_API_KEY=secret" } },
            env: { DEEPSEEK_API_KEY: "${HOST_DEEPSEEK_KEY}" },
            mounts: [{ source: "./native", target: "/dsh/native" }],
          },
        },
      },
      "/repo/playground.config.ts",
    );
    expect(config.targets.baseline?.home?.files?.[".env"]).toBe("DEEPSEEK_API_KEY=secret");
    expect(config.targets.baseline?.mounts).toEqual([
      { source: "./native", target: "/dsh/native" },
    ]);
  });

  it("rejects a mount target inside a built-in mount", () => {
    for (const target of ["/dsh/home", "/dsh/documents", "/dsh/home/nested", "relative"]) {
      const error = thrownBy(() =>
        parsePlaygroundConfig(
          {
            runtime: { containerCommand: ["docker"] },
            targets: { baseline: { mounts: [{ source: "./native", target }] } },
          },
          "/repo/playground.config.ts",
        ),
      );
      expect(error).toBeInstanceOf(ConfigError);
      expect(error.message).toContain("target");
    }
  });

  it("rejects empty target names and forbidden or escaping seed files at parse time", () => {
    expect(() =>
      parsePlaygroundConfig(
        { runtime: { containerCommand: ["docker"] }, targets: { "": {} } },
        "/repo/playground.config.ts",
      ),
    ).toThrow(ConfigError);
    expect(() =>
      parsePlaygroundConfig(
        {
          runtime: { containerCommand: ["docker"] },
          targets: { dev: { profileHome: { files: { "./package.json": "{}" } } } },
        },
        "/repo/playground.config.ts",
      ),
    ).toThrow(ConfigError);
  });

  it("returns null in optional mode when no config file exists, but fails when --config is explicit", async () => {
    const dir = makeTempDir();
    await expect(loadPlaygroundConfig({ cwd: dir, optional: true })).resolves.toBeNull();
    await expect(
      loadPlaygroundConfig({ cwd: dir, configFile: "missing.config.ts", optional: true }),
    ).rejects.toBeInstanceOf(ConfigError);
  });
});

describe("loadPlaygroundConfig", () => {
  it("loads a TypeScript config that branches on process.env", async () => {
    const dir = makeTempDir();
    writeFileSync(
      join(dir, "playground.config.ts"),
      `export default {
        runtime: { containerCommand: ["docker"], publicHost: "192.168.9.100" },
        targets: { baseline: {} },
        ...(process.env.PLAYGROUND_TEST_OPTIONAL ? { scenarios: ["scenarios/*.ts"] } : {}),
      };\n`,
    );
    process.env.PLAYGROUND_TEST_OPTIONAL = "1";
    try {
      const config = await loadPlaygroundConfig({ cwd: dir });
      expect(config.configFile).toBe(resolve(dir, "playground.config.ts"));
      expect(config.runtime.publicHost).toBe("192.168.9.100");
      expect(config.scenarios).toEqual(["scenarios/*.ts"]);
    } finally {
      delete process.env.PLAYGROUND_TEST_OPTIONAL;
    }
  });

  it("rejects static YAML and JSON config files discovered in cwd", async () => {
    const yamlDir = makeTempDir();
    writeFileSync(
      join(yamlDir, "playground.config.yaml"),
      "runtime:\n  containerCommand: [docker]\ntargets: {}\n",
    );
    await expect(loadPlaygroundConfig({ cwd: yamlDir })).rejects.toThrow(/script module/);
    await expect(loadPlaygroundConfig({ cwd: yamlDir })).rejects.toBeInstanceOf(ConfigError);

    const jsonDir = makeTempDir();
    writeFileSync(
      join(jsonDir, "playground.config.json"),
      JSON.stringify({ runtime: { containerCommand: ["docker"] }, targets: {} }),
    );
    await expect(loadPlaygroundConfig({ cwd: jsonDir })).rejects.toThrow(/script module/);
  });

  it("rejects an explicit non-script config file even when the file is valid", async () => {
    const dir = makeTempDir();
    writeFileSync(
      join(dir, "custom.json"),
      JSON.stringify({ runtime: { containerCommand: ["docker"] }, targets: {} }),
    );

    const error = await loadPlaygroundConfig({ cwd: dir, configFile: "custom.json" }).catch(
      (caught: unknown) => caught,
    );

    expect(error).toBeInstanceOf(ConfigError);
    expect((error as ConfigError).code).toBe("CONFIG");
    expect((error as ConfigError).message).toContain("script module");
  });

  it("rejects an extends field in a script config file", async () => {
    const dir = makeTempDir();
    writeFileSync(
      join(dir, "playground.config.mjs"),
      `export default { extends: "./base.config.mjs", runtime: { containerCommand: ["docker"] }, targets: {} };\n`,
    );

    const error = await loadPlaygroundConfig({ cwd: dir }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConfigError);
    expect((error as ConfigError).message).toContain("extends");
  });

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
