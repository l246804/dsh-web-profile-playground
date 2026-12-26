import { describe, expect, it } from "vite-plus/test";

import { PACKAGE_NAME } from "../src/index.ts";

describe("smoke", () => {
  it("exports the package name", () => {
    expect(PACKAGE_NAME).toBe("dsh-web-profile-playground");
  });
});
