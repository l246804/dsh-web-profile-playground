// Minimal DSH bundle for the dsh-playground plugin sandbox example.
// A Cordis plugin module only needs an apply function.
export const name = "dsh-playground-hello";

export function apply(ctx) {
  console.log("[dsh-playground-hello] plugin loaded");
  ctx.effect(() => () => console.log("[dsh-playground-hello] plugin unloaded"));
}
