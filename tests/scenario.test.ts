import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { afterEach, describe, expect, it } from "vite-plus/test";

import { defineScenario, loadScenarioById, loadScenarios, parseScenario } from "../src/scenario.ts";
import { ScenarioError } from "../src/errors.ts";

describe("defineScenario", () => {
  it("types and returns the scenario unchanged", () => {
    const input = {
      id: "demo",
      steps: [{ text: "open the page", screenshot: "after" as const }],
      rubric: "page opens",
    };
    expect(defineScenario(input)).toBe(input);
    // @ts-expect-error top-level screenshot is not a valid scenario field
    defineScenario({ ...input, screenshot: "after" });
    // @ts-expect-error steps are required
    defineScenario({ id: "demo", rubric: "page opens" });
  });
});

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "playground-scenario-"));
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

function writeScenario(dir: string, name: string, scenario: object): string {
  const file = join(dir, "scenarios", name);
  mkdirSync(join(dir, "scenarios"), { recursive: true });
  writeFileSync(file, `export default ${JSON.stringify(scenario)};\n`);
  return file;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("parseScenario", () => {
  it("accepts a minimal scenario and attaches its file path", () => {
    const scenario = parseScenario(
      {
        id: "settings-tab-panels",
        steps: [{ text: "open the settings page" }],
        rubric: "the tab switches",
      },
      "/repo/scenarios/settings-tab-panels.ts",
    );

    expect(scenario.id).toBe("settings-tab-panels");
    expect(scenario.steps).toEqual([{ text: "open the settings page" }]);
    expect(scenario.rubric).toBe("the tab switches");
    expect(scenario.file).toBe(resolve("/repo/scenarios/settings-tab-panels.ts"));
    expect(scenario.workspace).toBeUndefined();
    expect(scenario.targets).toBeUndefined();
  });

  it("accepts the three screenshot values and rejects other values", () => {
    for (const screenshot of ["before", "after", "both"] as const) {
      const scenario = parseScenario(
        { id: "x", steps: [{ text: "step", screenshot }], rubric: "r" },
        "/repo/scenarios/x.ts",
      );
      expect(scenario.steps[0]?.screenshot).toBe(screenshot);
    }

    const error = thrownBy(() =>
      parseScenario(
        { id: "x", steps: [{ text: "step", screenshot: "always" }], rubric: "r" },
        "/repo/scenarios/x.ts",
      ),
    );
    expect(error).toBeInstanceOf(ScenarioError);
    expect(error.message).toContain("screenshot");
  });

  it("rejects ids outside lowercase letters, digits and hyphens", () => {
    for (const id of ["Settings", "has_underscore", "has space", ""]) {
      const error = thrownBy(() =>
        parseScenario({ id, steps: [{ text: "step" }], rubric: "r" }, "/repo/scenarios/x.ts"),
      );
      expect(error).toBeInstanceOf(ScenarioError);
      expect(error.message).toContain("id");
    }
  });

  it("requires at least one step with text and a rubric", () => {
    expect(
      thrownBy(() => parseScenario({ id: "x", steps: [], rubric: "r" }, "/repo/scenarios/x.ts")),
    ).toBeInstanceOf(ScenarioError);
    expect(
      thrownBy(() =>
        parseScenario({ id: "x", steps: [{ text: "" }], rubric: "r" }, "/repo/scenarios/x.ts"),
      ),
    ).toBeInstanceOf(ScenarioError);
    expect(
      thrownBy(() => parseScenario({ id: "x", steps: [{ text: "step" }] }, "/repo/scenarios/x.ts")),
    ).toBeInstanceOf(ScenarioError);
  });

  it("accepts workspace files and both asset forms", () => {
    const scenario = parseScenario(
      {
        id: "x",
        steps: [{ text: "step" }],
        rubric: "r",
        workspace: {
          files: { "notes.md": "hello" },
          assets: {
            "a.txt": "./fixtures/a.txt",
            "b.txt": { source: "./fixtures/b.txt", readonly: true },
          },
        },
        targets: ["baseline"],
      },
      "/repo/scenarios/x.ts",
    );

    expect(scenario.workspace?.files).toEqual({ "notes.md": "hello" });
    expect(scenario.workspace?.assets).toEqual({
      "a.txt": "./fixtures/a.txt",
      "b.txt": { source: "./fixtures/b.txt", readonly: true },
    });
    expect(scenario.targets).toEqual(["baseline"]);
  });

  it("rejects a malformed workspace asset", () => {
    const error = thrownBy(() =>
      parseScenario(
        {
          id: "x",
          steps: [{ text: "step" }],
          rubric: "r",
          workspace: { assets: { "a.txt": { source: "ok", root: "home" } } },
        },
        "/repo/scenarios/x.ts",
      ),
    );
    expect(error).toBeInstanceOf(ScenarioError);
    expect(error.message).toContain("assets");
  });

  it("rejects a top-level screenshot field with its path", () => {
    const error = thrownBy(() =>
      parseScenario(
        {
          id: "x",
          steps: [{ text: "step" }],
          rubric: "r",
          screenshot: "after",
        },
        "/repo/scenarios/x.ts",
      ),
    );
    expect(error).toBeInstanceOf(ScenarioError);
    expect(error.message).toContain("screenshot");
  });

  it("accepts the suite of seed fields on a scenario", () => {
    const scenario = parseScenario(
      {
        id: "x",
        steps: [{ text: "step" }],
        rubric: "r",
        profile: { packages: ["./p.tgz"], patch: [{ insert: [{ id: "a" }] }] },
        workspace: { files: { "a.md": "a" } },
        home: { files: { ".env": "A=1" } },
        env: { A: "1" },
        mounts: [{ source: "./native", target: "/dsh/native" }],
      },
      "/repo/scenarios/x.ts",
    );
    expect(scenario.home?.files).toEqual({ ".env": "A=1" });
    expect(scenario.env).toEqual({ A: "1" });
    expect(scenario.mounts).toHaveLength(1);
  });
});

describe("loadScenarios", () => {
  it("expands config.scenarios globs relative to configDir and attaches file paths", async () => {
    const dir = makeTempDir();
    const alpha = writeScenario(dir, "alpha.mjs", {
      id: "alpha",
      steps: [{ text: "one" }],
      rubric: "r",
    });
    writeScenario(dir, "beta.mjs", { id: "beta", steps: [{ text: "two" }], rubric: "r" });

    const scenarios = await loadScenarios({
      configDir: dir,
      scenarios: ["scenarios/*.mjs"],
      targets: { baseline: {} },
    });

    expect(scenarios.map((scenario) => scenario.id)).toEqual(["alpha", "beta"]);
    expect(scenarios[0]?.file).toBe(resolve(alpha));
  });

  it("excludes files matched by a negated glob pattern", async () => {
    const dir = makeTempDir();
    writeScenario(dir, "alpha.ts", { id: "alpha", steps: [{ text: "one" }], rubric: "r" });
    writeScenario(dir, "draft-wip.ts", {
      id: "draft-wip",
      steps: [{ text: "two" }],
      rubric: "r",
    });

    const scenarios = await loadScenarios({
      configDir: dir,
      scenarios: ["./scenarios/**/*.ts", "!./scenarios/draft-*.ts"],
      targets: {},
    });

    expect(scenarios.map((scenario) => scenario.id)).toEqual(["alpha"]);
  });

  it("returns an empty list when no glob matches", async () => {
    const dir = makeTempDir();
    await expect(
      loadScenarios({ configDir: dir, scenarios: ["missing/*.mjs"], targets: {} }),
    ).resolves.toEqual([]);
  });

  it("rejects a scenario file whose extension is not a script module", async () => {
    const dir = makeTempDir();
    mkdirSync(join(dir, "scenarios"), { recursive: true });
    writeFileSync(
      join(dir, "scenarios", "static.json"),
      JSON.stringify({ id: "static", steps: [{ text: "a" }], rubric: "r" }),
      "utf8",
    );

    const error = await loadScenarios({
      configDir: dir,
      scenarios: ["scenarios/*.json"],
      targets: {},
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ScenarioError);
    expect((error as ScenarioError).message).toContain("static.json");
    expect((error as ScenarioError).message).toContain(".mjs");
  });

  it("rejects a mixed glob that picks up a non-script file next to a script scenario", async () => {
    const dir = makeTempDir();
    writeScenario(dir, "alpha.mjs", { id: "alpha", steps: [{ text: "a" }], rubric: "r" });
    writeFileSync(
      join(dir, "scenarios", "notes.txt"),
      JSON.stringify({ id: "notes", steps: [{ text: "a" }], rubric: "r" }),
      "utf8",
    );

    await expect(
      loadScenarios({ configDir: dir, scenarios: ["scenarios/*"], targets: {} }),
    ).rejects.toThrow(ScenarioError);
  });

  it("rejects duplicate scenario ids across files", async () => {
    const dir = makeTempDir();
    writeScenario(dir, "one.mjs", { id: "same", steps: [{ text: "a" }], rubric: "r" });
    writeScenario(dir, "two.mjs", { id: "same", steps: [{ text: "b" }], rubric: "r" });

    await expect(
      loadScenarios({ configDir: dir, scenarios: ["scenarios/*.mjs"], targets: {} }),
    ).rejects.toThrow(/Duplicate scenario id "same"/);
  });

  it("rejects a scenario whose targets is not a real config target", async () => {
    const dir = makeTempDir();
    writeScenario(dir, "alpha.mjs", {
      id: "alpha",
      steps: [{ text: "a" }],
      rubric: "r",
      targets: ["missing-target"],
    });

    await expect(
      loadScenarios({ configDir: dir, scenarios: ["scenarios/*.mjs"], targets: { baseline: {} } }),
    ).rejects.toThrow(/missing-target/);
  });

  it("accepts a scenario target that exists in config.targets", async () => {
    const dir = makeTempDir();
    writeScenario(dir, "alpha.mjs", {
      id: "alpha",
      steps: [{ text: "a" }],
      rubric: "r",
      targets: ["baseline"],
    });

    const scenarios = await loadScenarios({
      configDir: dir,
      scenarios: ["scenarios/*.mjs"],
      targets: { baseline: {} },
    });
    expect(scenarios[0]?.targets).toEqual(["baseline"]);
  });

  it("rejects an invalid scenario file with ScenarioError", async () => {
    const dir = makeTempDir();
    writeScenario(dir, "broken.mjs", { id: "Broken Id", steps: [{ text: "a" }], rubric: "r" });

    await expect(
      loadScenarios({ configDir: dir, scenarios: ["scenarios/*.mjs"], targets: {} }),
    ).rejects.toThrow(ScenarioError);
  });

  it("loads one scenario by id without requiring every file", async () => {
    const dir = makeTempDir();
    writeScenario(dir, "alpha.mjs", { id: "alpha", steps: [{ text: "a" }], rubric: "r" });
    writeScenario(dir, "beta.mjs", { id: "beta", steps: [{ text: "b" }], rubric: "r" });

    const scenario = await loadScenarioById(
      { configDir: dir, scenarios: ["scenarios/*.mjs"], targets: {} },
      "beta",
    );
    expect(scenario.id).toBe("beta");
  });

  it("reports an unknown scenario id with the known scenario files", async () => {
    const dir = makeTempDir();
    writeScenario(dir, "alpha.mjs", { id: "alpha", steps: [{ text: "a" }], rubric: "r" });

    await expect(
      loadScenarioById({ configDir: dir, scenarios: ["scenarios/*.mjs"], targets: {} }, "nope"),
    ).rejects.toThrow(/unknown scenario "nope".*alpha/);
  });

  it("matches scenarios by their id and reports a corrupt matching-id scenario without fallback", async () => {
    const dir = makeTempDir();
    writeScenario(dir, "other-name.mjs", { id: "login", steps: [{ text: "a" }], rubric: "r" });
    // A different scenario file whose filename happens to be "login.mjs" but whose id is different and valid:
    writeScenario(dir, "login.mjs", { id: "draft", steps: [{ text: "b" }], rubric: "r" });
    const config = { configDir: dir, scenarios: ["scenarios/*.mjs"], targets: {} };
    const found = await loadScenarioById(config, "login");
    expect(found.file).toBe(resolve(dir, "scenarios/other-name.mjs"));

    // A genuinely invalid file in the scenario glob fails clearly instead of being silently skipped:
    writeScenario(dir, "broken.mjs", { id: "BAD ID", steps: [{ text: "c" }], rubric: "r" });
    await expect(loadScenarioById(config, "login")).rejects.toThrow(/broken\.mjs/);
    writeFileSync(join(dir, "scenarios", "broken.mjs"), "export default {};\n", "utf8");
    rmSync(join(dir, "scenarios", "broken.mjs"));
    await expect(loadScenarioById(config, "missing")).rejects.toThrow(/known scenarios:/);
  });

  it("re-reads a scenario file when its modification time changes", async () => {
    const dir = makeTempDir();
    const file = writeScenario(dir, "alpha.mjs", {
      id: "alpha",
      steps: [{ text: "first" }],
      rubric: "r",
    });
    const config = { configDir: dir, scenarios: ["scenarios/*.mjs"], targets: {} };
    const first = await loadScenarioById(config, "alpha");
    expect(first.steps[0]?.text).toBe("first");

    writeFileSync(
      file,
      `export default ${JSON.stringify({ id: "alpha", steps: [{ text: "second" }], rubric: "r" })};\n`,
    );
    const bumped = new Date(Date.now() + 5000);
    utimesSync(file, bumped, bumped);
    const second = await loadScenarioById(config, "alpha");
    expect(second.steps[0]?.text).toBe("second");
  });
});
