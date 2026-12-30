import { fileURLToPath } from "node:url";

/** Absolute path of the bundled skill (English by default, Chinese with `"zh"`) next to `src/` or `dist/`. */
export function skillFilePath(language: "en" | "zh" = "en"): string {
  const file = language === "zh" ? "SKILL.zh.md" : "SKILL.md";
  return fileURLToPath(new URL(`../skills/dsh-web-profile-playground/${file}`, import.meta.url));
}
