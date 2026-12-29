import type { PatchRow } from "dsh-web-profile-playground";

import { modelPatch } from "./model-config.ts";

export const unattendedApproval: PatchRow[] = [
  { id: "approval", name: "@deepseek-ai/dsh-user-approval", config: { policy: "never" } },
  {
    id: "permission",
    name: "@deepseek-ai/dsh-permission-presets",
    config: {
      presets: { unattended: { sandbox: "workspace-write", approval: "never" } },
      defaultPreset: "unattended",
    },
  },
];

// A custom preset assembled from ordinary DSH plugin rows. Compare this with the
// stock "standard" preset in presets of dsh-web-app:
//   preset id, persona, filesystem/bash tools, a preset-scoped skill root, and
//   the review-policy skill mounted read-only from ./team-skills at /dsh/team-skills.
export const teamReviewerPresetRow: PatchRow = {
  insert: [
    {
      id: "preset-team-reviewer",
      name: "@deepseek-ai/dsh-agent-preset",
      config: {
        id: "team-reviewer",
        name: "Team Reviewer",
        description: "Core Platform review assistant with team policy and review_checklist tool",
        order: 0,
        plugins: [
          {
            id: "persona",
            name: "@deepseek-ai/dsh-persona",
            config: {
              prefix:
                "You are the Core Platform security and code review assistant. Always load your team policy skill and call the review_checklist tool before reviewing code. Prefix findings with severity labels P0, P1 or P2.",
            },
          },
          {
            id: "agent-instructions",
            name: "@deepseek-ai/dsh-agent-instructions",
            config: { maxBytes: 65536 },
          },
          { id: "tool-fs", name: "@deepseek-ai/dsh-tool-fs" },
          {
            id: "team-skill-filesystem",
            name: "@deepseek-ai/dsh-skill-filesystem",
            config: {
              providerName: "team-reviewer-skills",
              includeDefaultRoots: false,
              watch: false,
              customSkillDirs: ["/dsh/team-skills"],
            },
          },
          { id: "tool-skill", name: "@deepseek-ai/dsh-tool-skill" },
        ],
      },
    },
  ],
};

export const baselineProfilePatch: PatchRow[] = [...modelPatch, ...unattendedApproval];

export const teamReviewerProfilePatch: PatchRow[] = [
  ...baselineProfilePatch,
  teamReviewerPresetRow,
  {
    id: "agent-preset-registry",
    name: "@deepseek-ai/dsh-agent-preset-registry",
    config: { default: "team-reviewer" },
  },
];
