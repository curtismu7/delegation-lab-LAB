# Agent + Evidence refresh spec

**Status:** verified with disclosed canonical-kit and integration blockers below  **Owner:** curtismu7

## Goal

Deliver delegation-lab-LAB’s shared Agent + Evidence details run, preserve its teaching and policy tools, and refresh the merged UI kit without changing the delegation decision contract or touching live services. The two-UI rule is explicit: Console is the eventual landing page and Show details opens this view on the same run. Console waits for its shared kit; this change makes no local replacement and leaves its separate work untouched.

## Acceptance criteria

1. Until the shared Console kit is available, `#agent` remains the fallback details view; all existing explicit tab destinations still render. No local Console is added.
2. The default view has the shared agent and evidence columns, all five evidence views, step detail, and the lab's intro and explainer content.
3. Start over clears the run, conversation and server history, focuses the composer, and denies a live hold before clearing. `scripts/check-agent-standard.mjs` criteria 24–28 pass against this worktree.
4. The kit, its pins and its required dependencies/notices match meta commit `ae6cd2e77b0a3d2387af316bfaa48faf46d0c8b8` byte for byte; no vendored implementation is edited.
5. Real mode remains wired to the same view. Stubbed tests prove allowed, denied and held outcomes, redacted evidence, restricted upstream access, and no tenant contact.
6. Full tests, build, doctor, standards/pin/UI/CSS/shelf checks, Docker Mock smoke, gitleaks and forbidden-string checks run and their actual results are reported. This lab has no `e2e` script; its absence is not reported as a pass.
7. Browser evidence covers 1600 and 375 in light and dark, all five views, step detail, waiting/completed agent states and diagram-node containment. An independent reviewer approves the saved diff before the PR is ready.

## Known integration limits (2026-12-08 verification)

- The pinned Topology kit fits a fresh 375px canvas, but its resize observer leaves both outer nodes 40.5px outside after resizing an already-mounted desktop run. The bytes remain pinned; this requires a canonical kit repair, not a lab-specific vendored edit.
- The pinned AgentColumn announces "Started over" before the asynchronous reset returns. Lab code restores visible state and bounded shown-text storage after failure, but cannot remove that contradictory success announcement without editing the kit.
- After a failed hold denial, the pinned AgentColumn's next Reset skips denial and can clear a still-live hold. The first failed denial and failed server reset preserve the run/conversation; this retry path does not. Both Reset defects require canonical kit repair.
- `branding/ping-logo.png` is served by the built app, but the shared lab-proxy currently routes `/delegation-lab/branding/...` to the shelf. A proxy-route change is not authorized by the handoff; browser verification uses the lab's direct proof port, with its configured Host name, and serves real image pixels.
- The existing H1/font advisories and pinned-kit CSS findings are disclosed, not edited away.

## Unhappy paths

- No run: evidence has its starter state and Start over is unavailable with a reason.
- Held call: the first failed denial preserves the run and conversation; the pinned-kit retry exception is documented above.
- Repeat reset or a superseded response: no earlier run or hold is restored.
- Real upstream unavailable: the reported failure does not invent hops or a successful decision.
- Narrow layout: no horizontal page overflow; fresh-load nodes remain contained, with the mounted-resize exception documented above.

## Out of scope

Building Console while the shared ConsoleViews kit is unavailable, Agent + Decision, consumer-first layouts, Privilege doors, live tenant/model calls, generated-content rewrites unrelated to this UI refresh, existing Console PR #44 and its worktree, merges and submodule pin PRs.
