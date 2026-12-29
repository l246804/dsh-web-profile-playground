import { defineScenario } from "dsh-web-profile-playground";

export default defineScenario({
  id: "custom-reviewer-preset",
  workspace: {
    assets: {
      "src/sample-service.ts": "./fixtures/sample-service.ts",
    },
  },
  steps: [
    {
      text: "Open a new Session (the default preset should be the custom team preset) and send this message verbatim: 'Review src/sample-service.ts for security issues. Follow your team policy and checklist.'",
      screenshot: "after",
    },
    {
      text: "After the agent finishes, take a complete screenshot of the conversation and inspect the tool calls it made.",
      screenshot: "after",
    },
  ],
  rubric:
    "Pass when the session runs under the team-reviewer preset, the agent loads the review-policy skill or team checklist and calls the review_checklist tool, and the final reply flags logging process.env.TOKEN as a secret leak (P0). Fail if review_checklist is missing, the preset is the stock standard preset, or the token logging is not reported.",
  targets: ["teamReviewer"],
});
