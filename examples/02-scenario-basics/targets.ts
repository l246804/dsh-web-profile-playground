import type { Target } from "dsh-web-profile-playground";

import { modelPatch, unattendedApprovalPatch } from "./patches.ts";

export const targets = {
  // Empty seed. Use it for a manual look at an unseeded worker.
  baseline: {},
  // The target the two scenarios run against.
  unattended: {
    env: { DEEPSEEK_API_KEY: "${DEEPSEEK_API_KEY}" },
    profile: {
      patch: [...modelPatch, ...unattendedApprovalPatch],
    },
  },
} satisfies Record<string, Target>;
