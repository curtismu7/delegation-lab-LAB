# Relayed-change review follow-up spec

**Status:** six third-review findings, both fourth-review findings and all three fifth-review findings implemented and locally verified; PR #43 remains draft and unmerged **Owner:** repository owner

## Goal
Resolve the eight findings in Claude's second PR #43 review while preserving the owner-confirmed delegation contract. The PR remains draft and unmerged until a clean Claude PR re-review and the owner's live Real check; merging belongs to Claude only.

## Third-review acceptance criteria
1. A pending real server HOLD reveals all six hops: its policy evaluation is `ok`, `tool-held` is the first pausing hop, and the server-produced hop list is rendered in the UI regression.
2. `act: null` produces the ordinary PERMIT/DENY policy result for a non-HOLD tool; only a policy HOLD is rejected as `invalid_act` before a hold is created.
3. Pending owner interaction and all original "What to type" chips remain visible together without a vendored-kit edit.
4. Owner-card visibility is refreshed from the workspace server's pending hold after chat, answer and Reset, independently of whichever run is displayed. Unrelated chat retains it; Mock Reset removes it; approval addresses the captured original turn.
5. Evidence text reports **0 clean / 5 drift / 3 enforced FAIL**, not five passing states. An unexpected `/api/chat` error returns generic `internal_error` without its internal message and without a production error hook.

## Acceptance criteria
1. A Real or Mock chat response without `run` displays its reply and leaves the prior run, evidence and owner card unchanged; a UI regression covers both a model answer and `hold_pending`.
2. Resetting a held change records `reset_while_held` without `confirmedBy`, through both Reset and Mock chat; tests assert the property is absent.
3. A policy HOLD maps to `verdict: "held"`, not `skip`, with a direct evidence regression.
4. `runToolOverride` is absent from production and test helpers. Real error tests use only the shared SDK boundary and the actual lab tool or are dropped if no real error path can be reached honestly.
5. The new owner-approval button resolves the enforced UI P9 finding without an unexplained waiver; the PR body reports the three base-inherited gate/diagram/talk FAILs accurately.
6. Approval at the original expiry produces `token_expired`, clears the hold and records no dispatch; missing expiry must fail this regression.
7. Mock owner text including `approves.` and `approved` resolves the existing hold rather than creating a new one.
8. Approval validates against the lab actor allow-list rather than the captured actor. A malformed `act: null` cannot create a hold.

## Fourth-review acceptance criteria
1. A server hold remains visible when its Real turn ends in a later PERMIT, after chat errors and after an empty reload. Preserve the held-turn association when possible; otherwise use the latest turn or a lab-local agent-only entry, and synchronize on mount and after errors without allowing stale replies to restore an answered hold.
2. While the server hold is pending, the Now line waits and names its owner; it does not announce that the run ended at a hold.
3. A and C regressions, the Now-line regression, approval/DENY, unrelated runs and Reset remain green. Repairs stay lab-local, with no shared-kit edit or re-vendor.

## Fifth-review acceptance criteria
1. An owner answer updates its captured turn or appends the engine's reply when no turn has that id; A and C tests assert the answer text and cleared card.
2. A pending hold forces the waiting Now line only while the selected run is HOLD; an unrelated PERMIT retains its finished Now wording.
3. Mounting with a non-zero `resetSignal` restores an existing server hold without weakening the invalidation performed by subsequent Reset actions.
4. A 502 response without `hold` after an initially empty mount re-reads `/api/hold` and shows a newly pending server card.
5. New regressions fail before the repair, full verification follows, and no shared-kit file changes.

## Unhappy paths
- A chat failure, late response or missing original turn cannot discard or duplicate pending owner interaction; Reset/unmount invalidates outstanding hold reads.
- Failed approval revalidation remains denial-only, clears the held operation and never emits `tool-dispatched`.
- Reset is attributable to Reset, not owner confirmation.
- Expiration and actor checks are evaluated at approval, not bypassed through stored token claims.

## Out of scope
Live model/tenant calls, shared-kit re-vendoring, vendored-kit upgrades, pins, container rebuilds, Story mode and PR merges.

## Protected / must not break
Existing `AgentError` and lab `{status, code}` HTTP shapes; generic handling of unexpected errors; per-workspace holds; the retained shared-kit reveal BLOCKED disclosure; four honest Real stub tests (three scenarios plus the actual second-call `hold_pending` lab-tool error).

## Verification plan
Run failing-first narrow regressions, full server and web suites, production build, doctor, Postman and UI checks, then browser-check the Mock interaction with screenshots. Re-read the remote head and push once without force; leave the PR draft and unmerged, the latest review as **Fifth review at f5d0acf: close, three small defects**, and the owner's live Real step outstanding. Do not request or wait for another review in this task.

## Fifth-review verification evidence

- Failing-first focused regressions reproduced missing owner reply text in A and C, waiting wording on an unrelated PERMIT and discarded mount synchronization with non-zero `resetSignal`. Focused final UI file: **12/12**; fresh full gate: **107 server**, **598 web passed + 1 intentional todo**, **21 script tests**.
- Production build **694 modules**, doctor **14/14**, generators and Postman generation with no artifact drift, fresh-server Postman **11 requests / 11 assertions / 0 failures**, canonical stylesheet/pin and no-attribution checks pass.
- Chromium **7/7 checks**, no page errors: A and C owner replies appear in chat; an unrelated PERMIT remains Done beside ALLOWED; Reset followed by remount with non-zero `resetSignal` stays empty; a still-pending hold is restored on return to the tab; a 502 without `hold` resynchronizes an initially empty workspace. Waiting, owner-reply, unrelated-run and restored-card screenshots inspected; no horizontal overflow.
- Current shared UI checker against this exact worktree: **5 clean / 0 drift**. The checker invocation reports no enforced pages because the direct worktree app id is advisory; the prior **3 enforced PASS** result remains recorded below, and advisory `T5, S1` is not claimed fixed. No shared-kit file changed.
- Air was unreachable, so verification ran locally one command at a time. No live model or tenant was called. `Real: wired and stub-tested (4 Real tests) | BLOCKED: owner's live Real check`.

## Fourth-review verification evidence

- Failing-first focused regressions reproduced missing cards in Real case A and reload/`hold_pending` case C, plus the terminal hold wording. Focused final UI file: **10/10**; full gate: **107 server**, **596 web passed + 1 intentional todo**, **21 script tests**. All three new regressions retained the original reported assertions.
- Production build **694 modules**, doctor **14/14**, generators with no artifact drift, fresh isolated-port Postman **11 requests / 11 assertions / 0 failures**, canonical stylesheet/pin and no-attribution checks pass.
- Chromium **5/5 checks**, no page errors: waiting Now names companionUser; reload creates a standalone card with requester attribution from `GET /api/hold`; post-reload approval clears it and completes PERMIT; a later PERMIT retains a new server hold; top-menu Reset and subsequent mount sync leave it cleared. Waiting, reload and unrelated-run screenshots inspected; no horizontal overflow.
- The current shared checker against a symlink to this worktree reports **5 clean / 0 drift / 3 enforced PASS**. This supersedes the earlier **0 clean / 5 drift / 3 enforced FAIL** observation after shared-kit/checker changes; that earlier third-review result remains recorded below rather than rewritten. Advisory `T5, S1` remains disclosed. No shared file changed in this repair.
- Air was unreachable, so verification ran locally one command at a time. No live model or tenant was called. `Real: wired and stub-tested (4 Real tests) | BLOCKED: owner's live Real check`.

## Third-review verification evidence (historical)

- Failing-first third-review regressions cover HOLD evidence, HOLD-only malformed `act`, card/chips coexistence, unrelated and run-less replies, Mock Reset and the generic `/api/chat` error. Focused final UI file: **8/8**; full gate: **107 server**, **594 web passed + 1 intentional todo**, **21 script tests**.
- Production build **694 modules**, doctor **14/14**, generators with no artifact drift, Postman **11/11 assertions against a fresh isolated server**, canonical stylesheet/pin and no-attribution checks pass.
- Four in-process Real tests pass; no live model or tenant was called. Earlier expiry, captured-actor and malformed-`act` mutation proofs retain their failing-first regressions.
- Direct checker execution against the real worktree path reports **0 clean / 5 drift / 3 enforced FAIL** (gate, diagram, talk: inherited P10); it exits 1. The agent/card changes are not presented as five passing UI states. Advisory `T5, S1` remains disclosed. The shared-kit hold disclosure remains: **BLOCKED: shared kit, useRevealedHops pauses on an answered held hop**.
- Chromium **7/7 checks**, no page errors: all six real-server HOLD hops, readable tool/CIBA detail, card and five chips together, usable composer, unrelated reply retaining the original-turn card and original approval, Mock Reset, top-menu Reset, and desktop/mobile light/dark layouts without horizontal overflow. All four screenshots inspected; the temporary Mock server was stopped.
- Air was unreachable, so verification ran locally one command at a time. `Real: wired and stub-tested (4 Real tests) | BLOCKED: owner's live Real check`. Latest PR review remains **Third review at fe4091e: not clean**; no re-review or merge was requested.
