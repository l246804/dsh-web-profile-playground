import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";

import { PACKAGE_NAME, skillFilePath } from "../src/index.ts";

describe("smoke", () => {
  it("exports the package name", () => {
    expect(PACKAGE_NAME).toBe("dsh-web-profile-playground");
  });

  it("returns existing English and Chinese skill files", () => {
    const en = skillFilePath();
    const enExplicit = skillFilePath("en");
    const zh = skillFilePath("zh");

    expect(en).toBe(enExplicit);
    expect(en.endsWith("skills/dsh-web-profile-playground/SKILL.md")).toBe(true);
    expect(zh.endsWith("skills/dsh-web-profile-playground/SKILL.zh.md")).toBe(true);
    expect(existsSync(en)).toBe(true);
    expect(existsSync(zh)).toBe(true);

    for (const file of [en, zh]) {
      const text = readFileSync(file, "utf8");
      expect(text).toMatch(/^---\nname: dsh-web-profile-playground\ndescription: .+\n---\n/);
    }
  });
});
