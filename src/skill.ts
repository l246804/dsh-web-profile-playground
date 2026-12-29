import { fileURLToPath } from "node:url";

/** Absolute path of the bundled skill that ships next to `src/` or `dist/`. */
export function skillFilePath(): string {
  return fileURLToPath(new URL("../skills/dsh-web-profile-playground/SKILL.md", import.meta.url));
}
