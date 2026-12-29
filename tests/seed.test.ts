import { describe, expect, it } from "vite-plus/test";

import { ConfigError } from "../src/errors.ts";
import {
  CORE_PATCH,
  PatchRowSchema,
  mergeSeeds,
  patchLayersFor,
  resolveSeedEnv,
} from "../src/seed.ts";

describe("mergeSeeds", () => {
  it("concatenates profile packages without duplicates", () => {
    const seed = mergeSeeds(
      { profile: { packages: ["./a.tgz", "./b.tgz"] } },
      { profile: { packages: ["./b.tgz", "./c.tgz"] } },
    );

    expect(seed.profile.packages).toEqual(["./a.tgz", "./b.tgz", "./c.tgz"]);
  });

  it("keeps user patch rows separate from CORE_PATCH and puts them on the profile layer", () => {
    const seed = mergeSeeds({ profile: { patch: [{ id: "agent-default-model" }] } });

    expect(seed.profile.patch).toEqual([{ id: "agent-default-model" }]);
    const layers = patchLayersFor(seed.profile.patch);
    expect(layers.home).toEqual([...CORE_PATCH]);
    expect(layers.profile).toEqual([{ id: "agent-default-model" }]);
  });

  it("keeps one user row per id with the later scenario row winning", () => {
    const seed = mergeSeeds(
      { profile: { patch: [{ id: "same", config: { value: 1 } }] } },
      { profile: { patch: [{ id: "same", config: { value: 2 } }] } },
    );

    const rows = seed.profile.patch.filter((row) => "id" in row && row.id === "same");
    expect(rows).toEqual([{ id: "same", config: { value: 2 } }]);
  });

  it("allows a user row to override a CORE_PATCH id", () => {
    const seed = mergeSeeds({
      profile: { patch: [{ id: "workspace-controller", config: { documentsDirectory: "/x" } }] },
    });

    expect(seed.profile.patch).toEqual([
      { id: "workspace-controller", config: { documentsDirectory: "/x" } },
    ]);
    const layers = patchLayersFor(seed.profile.patch);
    expect(layers.home.map((row) => row.id)).toEqual(["hmr", "client-hmr"]);
    expect(layers.profile).toHaveLength(1);
  });

  it("accepts cordis override fields like group, inject and intercept on id rows", () => {
    const row = { id: "p", group: true, inject: ["llm"], intercept: { a: true } };
    expect(PatchRowSchema.safeParse(row).success).toBe(true);
    expect(PatchRowSchema.safeParse({}).success).toBe(false);
    expect(PatchRowSchema.safeParse(42).success).toBe(false);
  });

  it("merges workspace and home files by path", () => {
    const seed = mergeSeeds(
      { workspace: { files: { "target.md": "t" } }, home: { files: { "a.env": "a" } } },
      { workspace: { files: { "scenario.md": "s" } }, home: { files: { "b.env": "b" } } },
    );

    expect(seed.workspace.files).toEqual({ "target.md": "t", "scenario.md": "s" });
    expect(seed.home.files).toEqual({ "a.env": "a", "b.env": "b" });
  });

  it("rejects the same destination path declared by both target and scenario", () => {
    expect(() =>
      mergeSeeds(
        { workspace: { files: { "notes.md": "target" } } },
        { workspace: { files: { "notes.md": "scenario" } } },
      ),
    ).toThrow(/notes\.md.*both the target and the scenario/);
    expect(() =>
      mergeSeeds(
        { workspace: { files: { "notes.md": "target" } } },
        { workspace: { assets: { "notes.md": "notes.md" } } },
      ),
    ).toThrow(ConfigError);
  });

  it("rejects the same env key declared by both target and scenario", () => {
    expect(() => mergeSeeds({ env: { A: "1" } }, { env: { A: "2" } })).toThrow(
      /env key "A".*both the target and the scenario/,
    );
  });

  it("merges mounts", () => {
    const seed = mergeSeeds(
      { mounts: [{ source: "./a", target: "/dsh/native" }] },
      { mounts: [{ source: "./b", target: "/dsh/other" }] },
    );
    expect(seed.mounts).toEqual([
      { source: "./a", target: "/dsh/native" },
      { source: "./b", target: "/dsh/other" },
    ]);
  });

  it("rejects a duplicate mount target", () => {
    expect(() =>
      mergeSeeds(
        { mounts: [{ source: "./a", target: "/dsh/native" }] },
        { mounts: [{ source: "./b", target: "/dsh/native" }] },
      ),
    ).toThrow(/mount target.*both the target and the scenario/);
  });
});

describe("resolveSeedEnv", () => {
  it("resolves ${VAR} references from the host environment", () => {
    expect(resolveSeedEnv({ KEY: "${HOST_KEY}" }, { HOST_KEY: "secret" })).toEqual({
      KEY: "secret",
    });
  });

  it("reports the missing host variable by name", () => {
    expect(() => resolveSeedEnv({ KEY: "${HOST_KEY}" }, {})).toThrow(/HOST_KEY/);
  });
});
