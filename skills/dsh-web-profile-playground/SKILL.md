---
name: dsh-web-profile-playground
description: Prepare an isolated DSH web profile worker, run one scenario at it, and collect the screenshots a scenario asks for.
---

# dsh-web-profile-playground

Use this skill when a task asks you to check a DSH Web profile scenario against the real
DSH Web UI.

## Commands

1. `dsh-playground doctor --json` checks the environment. If it reports a missing image,
   run `dsh-playground image build`.
2. `dsh-playground prepare --scenario <id> --target <name> --json` starts a worker and
   returns `url`, `home`, `workspace`, `stateFile`, and `scenarioFile`.
3. `dsh-playground prepare --target <name> --json` is a manual preview. It has no
   scenario and no screenshot requirement.
4. `dsh-playground stop --target <name> --scenario <id>` stops a scenario worker; add
   `--scenario` whenever `prepare` used `--scenario`. `stop --target <name>` stops a
   manual preview. Stop keeps its files.
   Only `prepare --reset` deletes them.

`list --json` returns the known scenarios and workers.

## Driving the scenario

Read `scenarioFile` and follow its `steps` in the browser at `url`. The scenario's
`rubric` is for your judgement and does not go to the session under test. Send only
the task text from the steps to that session.

When a step has `screenshot`, take a complete screenshot at that boundary (`before`,
`after`, or `both`).

A complete screenshot includes every scrollable area. Before capture, find elements
whose `scrollHeight` exceeds `clientHeight` and set `height: auto`, `max-height: none`,
and `overflow: visible`. Wait for paint, take the page screenshot, then restore the
original styles. A normal viewport screenshot is not enough.

Session files are already in the worker home after the run. Read them there; the
playground does not parse them.

## Boundaries

The playground does not judge, report, or analyze. Write any report your own task asks
for. It also never operates a browser; use your browser tool.
