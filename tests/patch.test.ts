import { describe, expect, it } from "vite-plus/test";

import { js, PatchJsExpression, stringifyPatchYaml } from "../src/patch.ts";
import { PatchRowSchema } from "../src/seed.ts";

describe("js and stringifyPatchYaml", () => {
  it("serializes js() as a !!js tag and keeps ordinary strings literal", () => {
    const text = stringifyPatchYaml([
      {
        id: "tool-pwsh",
        disabled: js`process.platform === "win32"`,
        config: { label: "Windows shell", script: "!!js literal" },
      },
    ]);
    expect(text).toContain('!!js "process.platform === \\"win32\\""');
    expect(text).toContain('"disabled": !!js');
    expect(text).toContain('"script": "!!js literal"');
  });

  it("serializes unquoted simple expressions and folds multiline code into one line", () => {
    const text = stringifyPatchYaml([
      { id: "a", disabled: js`true` },
      { id: "b", config: { path: js`process\n  .platform` } },
    ]);
    expect(text).toContain('"disabled": !!js true');
    expect(text).toContain('"path": !!js "process .platform"');
  });

  it("accepts PatchJsExpression on disabled and rejects empty expressions", () => {
    expect(PatchRowSchema.safeParse({ id: "x", disabled: js`false` }).success).toBe(true);
    expect(new PatchJsExpression("false") instanceof PatchJsExpression).toBe(true);
    expect(() => js``).toThrow(/must not be empty/);
  });
});
