import { defineScenario } from "dsh-web-profile-playground";

export default defineScenario({
  id: "settings-page",
  steps: [
    {
      text: "Open Settings and then the Models section.",
      screenshot: "after",
    },
    {
      text: "Confirm the default model shows provider deepseek-official, model deepseek-flash and reasoning effort low, the same row the unattended target profile.patch sets.",
      screenshot: "after",
    },
    {
      text: "Confirm the permission preset default in Settings shows unattended.",
      screenshot: "after",
    },
  ],
  rubric:
    "Pass when the Settings page opens and its model route matches provider deepseek-official, model deepseek-flash, reasoning effort low, and the default permission preset shows unattended. Fail if the page shows another model, an empty model list or a different default permission preset.",
  targets: ["unattended"],
});
