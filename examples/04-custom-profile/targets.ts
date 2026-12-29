import type { Target } from "dsh-web-profile-playground";

import { envForModel } from "./model-config.ts";
import { baselineProfilePatch, teamReviewerProfilePatch } from "./patches.ts";

export const targets = {
  baseline: {
    env: envForModel,
    profile: { patch: baselineProfilePatch },
  },
  teamReviewer: {
    mounts: [{ source: "./team-skills", target: "/dsh/team-skills", readonly: true }],
    env: envForModel,
    dshHome: {
      files: {
        "AGENTS.md": [
          "# Core Platform workspace rules",
          "",
          "This home was customized by examples/04-custom-profile.",
          "Default preset: team-reviewer. Review policy skill: review-policy.",
          "",
        ].join("\n"),
      },
    },
    profileHome: {
      files: {
        "team-profile-notes.md":
          "# Web profile notes\n\nThis file was written into profileHome ($DSH_HOME/profiles/web/) before worker start.\n",
      },
    },
    profile: {
      packages: ["./vendor/team-review-toolkit-1.0.0.tgz"],
      patch: teamReviewerProfilePatch,
    },
  },
} satisfies Record<string, Target>;
