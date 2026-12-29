import type { PatchRow } from "dsh-web-profile-playground";

export const modelPatch: PatchRow[] = [
  {
    id: "agent-default-model",
    name: "@deepseek-ai/dsh-agent-default-model",
    config: {
      provider: "deepseek-official",
      model: "deepseek-flash",
      reasoningEffort: "low",
    },
  },
];

export const unattendedApprovalPatch: PatchRow[] = [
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

// For a host-local model gateway, add an llm-pi-ai row. In the default
// bridge network the container's 127.0.0.1 is the container itself, so
// write the host as host.docker.internal:
// {
//   id: "llm-pi-ai",
//   name: "@deepseek-ai/dsh-llm-pi-ai",
//   config: {
//     providers: {
//       "local-gateway": {
//         apiKeyEnv: "LOCAL_GATEWAY_API_KEY",
//         api: "openai-completions",
//         baseURL: "http://host.docker.internal:8317/v1",
//         models: [{ id: "local-model" }],
//       },
//     },
//   },
// }
// With runtime.networkMode: "host", http://127.0.0.1:8317/v1 works as is.
