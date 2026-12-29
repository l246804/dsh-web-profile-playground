import { defineScenario } from "dsh-web-profile-playground";

export default defineScenario({
  id: "stock-preset",
  steps: [
    {
      text: "Open the Agent preset selector in a new Session. Confirm the preset list and default preset, then take a complete screenshot of the selector.",
      screenshot: "after",
    },
  ],
  rubric:
    "Pass when the stock standard preset is the default on the baseline target and no team-reviewer custom preset is listed as the default. Fail if team-reviewer is the active preset here.",
  targets: ["baseline"],
});
