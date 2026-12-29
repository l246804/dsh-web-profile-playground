export default {
  id: "poteto-default",
  steps: [
    {
      text: "Open the returned URL, start a new Session and confirm the Poteto mode control is on by default. pstack/settings.json sets potetoDefault true.",
      screenshot: "after",
    },
    {
      text: "Open the pstack role or model panel and confirm the routes from pstack/models.json appear, for example bug-fix and swarm workers point at deepseek-official/deepseek-flash with effort low.",
      screenshot: "after",
    },
    {
      text: "Ask the session whether poteto mode is active and which pstack skills it can see. Confirm the answer has no plugin error.",
    },
  ],
  rubric:
    "Pass when the pstack plugin is loaded: the Poteto mode starts on for a new Session, the role list shows the seeded models.json routes, and the session can answer about pstack skills. Fail if the plugin is missing, the default is off or no seeded role route appears.",
  targets: ["withPlugin"],
};
