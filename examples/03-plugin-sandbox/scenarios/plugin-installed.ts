import { defineScenario } from "dsh-web-profile-playground";

export default defineScenario({
  id: "plugin-installed",
  steps: [
    {
      text: "Open the Web UI at the returned URL. Open the plugin manager page and confirm dsh-playground-hello is listed as installed and enabled.",
      screenshot: "after",
    },
    {
      text: "Open a new Session and ask the agent whether the dsh-playground-hello plugin is loaded.",
    },
  ],
  rubric:
    "Pass when the plugin manager lists dsh-playground-hello as installed and enabled. Fail if the plugin is absent or reports a load error.",
  targets: ["withPlugin"],
});
