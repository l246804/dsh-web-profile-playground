import { describe, expect, it } from "vite-plus/test";

import { NODE_ENGINE_RANGE, satisfiesNodeEngine } from "../src/package-meta.ts";

describe("satisfiesNodeEngine", () => {
  it("checks the boundaries of the DSH node engine range", () => {
    expect(satisfiesNodeEngine("24.22.2")).toBe(false);
    expect(satisfiesNodeEngine("24.22.3")).toBe(true);
    expect(satisfiesNodeEngine("25.0.0")).toBe(false);
    expect(satisfiesNodeEngine("26.13.1")).toBe(true);
  });

  it("accepts later versions inside the caret major and above the >= floor", () => {
    expect(satisfiesNodeEngine("24.99.0")).toBe(true);
    expect(satisfiesNodeEngine("26.13.0")).toBe(false);
    expect(satisfiesNodeEngine("27.0.0")).toBe(true);
  });

  it("understands explicit ranges with both clause forms", () => {
    expect(satisfiesNodeEngine("22.0.0", ">=22.0.0")).toBe(true);
    expect(satisfiesNodeEngine("22.0.0", "^22.1.0")).toBe(false);
    expect(satisfiesNodeEngine("24.0.0", "^24.22.3 || >=26.13.1")).toBe(false);
  });

  it("reads the range from package.json engines.node", () => {
    expect(NODE_ENGINE_RANGE).toBe("^24.22.3 || >=26.13.1");
  });

  it("follows semver prerelease rules for ranges with and without prerelease floors", () => {
    expect(satisfiesNodeEngine("24.22.3-rc.1")).toBe(false);
    expect(satisfiesNodeEngine("24.22.3-rc.1", ">=24.22.3-rc.1")).toBe(true);
    expect(satisfiesNodeEngine("24.23.0-rc.1", "^24.22.3")).toBe(false);
  });
});
