import { defineScenario } from "dsh-web-profile-playground";

export default defineScenario({
  id: "workspace-note",
  workspace: {
    files: {
      "README.md": [
        "# Workspace note",
        "",
        "This file was seeded by the workspace-note scenario.",
        "The first line is the title.",
        "",
      ].join("\n"),
      "notes/todo.md": [
        "# Todo",
        "",
        "- [ ] Verify the seeded file list",
        "- [ ] Read fixtures/sample.txt",
        "",
      ].join("\n"),
    },
    assets: {
      "fixtures/sample.txt": "./fixtures/sample.txt",
    },
  },
  steps: [
    {
      text: "Open the Web UI at the returned URL and confirm the default workspace lists README.md, notes/todo.md and fixtures/sample.txt.",
      screenshot: "after",
    },
    {
      text: "Open README.md and confirm its text is the seeded text. Then start a new Session and ask the agent to list the files in the default workspace.",
      screenshot: "after",
    },
    {
      text: "Ask the agent to read notes/todo.md and report its two todo items.",
    },
  ],
  rubric:
    "Pass when the default workspace shows all three seeded files with their exact content and a new Session answers from README.md and notes/todo.md without reading files outside the workspace. Fail if a file is missing or the answer contradicts the seeded text.",
  targets: ["unattended"],
});
