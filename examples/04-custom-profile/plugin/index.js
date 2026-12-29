// Zero-dependency Cordis plugin: registers one model-facing tool and reads config
// from its cordis.patch.yml row. No imports outside node: builtins are needed.
export const name = "team-review-toolkit";
export const inject = ["tools"];

export function apply(ctx, config = {}) {
  const teamName = typeof config.teamName === "string" ? config.teamName : "Core Platform";

  ctx.tools.register({
    name: "review_checklist",
    description: `Return the ${teamName} team's mandatory review checklist items for a language.`,
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        language: {
          type: "string",
          description: "Programming language tag, for example ts, go or python.",
        },
      },
      required: ["language"],
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          team: { type: "string" },
          items: { type: "array", items: { type: "string" } },
        },
        required: ["team", "items"],
      },
      render(_args, value) {
        const text =
          `${value.team} checklist:\n` +
          value.items.map((item, i) => `${i + 1}. ${item}`).join("\n");
        return [{ type: "text", text }];
      },
    },
    async execute(args) {
      return {
        team: teamName,
        items: [
          `[${teamName}] Validate all external inputs before use (${args.language}).`,
          `[${teamName}] Add or update unit tests for changed branches.`,
          `[${teamName}] Never log secrets or credentials.`,
        ],
      };
    },
  });
}
