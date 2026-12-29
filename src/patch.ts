import { randomBytes } from "node:crypto";

/** A deferred `!!js` expression in a loader patch row, evaluated by DSH at mount time. */
export class PatchJsExpression {
  readonly code: string;

  constructor(code: string) {
    const trimmed = code.trim();
    if (trimmed === "") throw new Error("js() expression must not be empty");
    this.code = trimmed;
  }
}

/**
 * Mark a string or template literal as a DSH `!!js` expression in `profile.patch`:
 * `js`process.platform === "win32"`` or `js("process.platform")`. Plain strings stay
 * literal values; use `js` only where the Cordis loader evaluates an expression.
 */
export function js(
  strings: TemplateStringsArray | string,
  ...values: unknown[]
): PatchJsExpression {
  if (typeof strings === "string") return new PatchJsExpression(strings);
  const code = strings.reduce(
    (text, part, index) => text + part + (index < values.length ? String(values[index]) : ""),
    "",
  );
  return new PatchJsExpression(code);
}

export function isPatchJsExpression(value: unknown): value is PatchJsExpression {
  return value instanceof PatchJsExpression;
}

/**
 * Serialize patch rows to Cordis entry-list YAML. JSON text is a subset of YAML, so
 * literals reuse JSON encoding and `js()` markers become `!!js` scalars.
 */
export function stringifyPatchYaml(rows: readonly unknown[]): string {
  const expressions: string[] = [];
  const placeholderPrefix = `__dsh_pg_js_${randomBytes(8).toString("hex")}_`;

  const toPlain = (value: unknown): unknown => {
    if (isPatchJsExpression(value)) {
      const index = expressions.push(value.code) - 1;
      return `${placeholderPrefix}${index}__`;
    }
    if (Array.isArray(value)) return value.map(toPlain);
    if (value !== null && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, toPlain(entry)]));
    }
    return value;
  };

  const json = JSON.stringify(toPlain(rows), null, 2);
  return json.replace(/"(__dsh_pg_js_[0-9a-f]+_\d+__)"/g, (_match, token: string) => {
    const index = Number(token.slice(placeholderPrefix.length, -2));
    const code = expressions[index] ?? "undefined";
    const singleLine = code.replace(/\s*\n\s*/g, " ");
    return `!!js ${/[\s:#{}[\],&*!|>'"%@`]/.test(singleLine) ? JSON.stringify(singleLine) : singleLine}`;
  });
}
