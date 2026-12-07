# Relayed-change review follow-up spec

**Status:** draft **Owner:** repository owner

## Goal
Resolve the eight findings in Claude's second PR #43 review while preserving the owner-confirmed delegation contract. The PR remains draft and unmerged until a clean Claude PR re-review and the owner's live Real check; merging belongs to Claude only.

## Acceptance criteria
1. A Real or Mock chat response without `run` displays its reply and leaves the prior run, evidence and owner card unchanged; a UI regression covers both a model answer and `hold_pending`.
2. Resetting a held change records `reset_while_held` without `confirmedBy`, through both Reset and Mock chat; tests assert the property is absent.
3. A policy HOLD maps to `verdict: "held"`, not `skip`, with a direct evidence regression.
4. `runToolOverride` is absent from production and test helpers. Real error tests use only the shared SDK boundary and the actual lab tool or are dropped if no real error path can be reached honestly.
5. The new owner-approval button resolves the enforced UI P9 finding without an unexplained waiver; the PR body reports the three base-inherited gate/diagram/talk FAILs accurately.
6. Approval at the original expiry produces `token_expired`, clears the hold and records no dispatch; missing expiry must fail this regression.
7. Mock owner text including `approves.` and `approved` resolves the existing hold rather than creating a new one.
8. Approval validates against the lab actor allow-list rather than the captured actor. A malformed `act: null` cannot create a hold.

## Unhappy paths
- A run-less response cannot discard pending owner interaction or fabricate run evidence.
- Failed approval revalidation remains denial-only, clears the held operation and never emits `tool-dispatched`.
- Reset is attributable to Reset, not owner confirmation.
- Expiration and actor checks are evaluated at approval, not bypassed through stored token claims.

## Out of scope
Live model/tenant calls, shared-kit re-vendoring, vendored-kit upgrades, pins, container rebuilds, Story mode and PR merges.

## Protected / must not break
Existing `AgentError` and lab `{status, code}` HTTP shapes; generic handling of unexpected errors; per-workspace holds; the retained shared-kit reveal BLOCKED disclosure; four honest Real stub tests (three scenarios plus the actual second-call `hold_pending` lab-tool error).

## Verification plan
Run failing-first narrow regressions, full server and web suites, production build, doctor, Postman and UI checks, then browser-check the Mock interaction with screenshots. Push only after re-reading the remote head, keep CI green, obtain another Claude PR review, and leave the owner's live Real step outstanding.

## Verification evidence

- Full local gate: **106 server**, **591 web passed + 1 intentional todo**, **21 script tests**; production build **694 modules**, doctor **14/14**, Postman **11/11 assertions**.
- Four in-process Real tests pass. All three scenario tests independently fail with the Real branch deleted; expiry, captured-actor and malformed-`act` mutations fail their focused regressions. Temporary source edits were restored byte-for-byte.
- Enforced UI patterns pass all five checked agent/gate/diagram/talk states including P9; the three inherited base P10 failures remain disclosed in the PR body.
- Chromium **50/50 checks**, including retained owner card/evidence after both run-less replies, original-hold approval, `approves.` and `approved`; desktop/mobile, light/dark screenshots inspected.
- Air was unreachable, so this verification ran locally one command at a time. No live model or tenant was called.
