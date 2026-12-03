# Delegation Lab final-UI conversion

**Status:** draft **Owner:** curtismu7 **Tier:** 2

## Goal
Bring Delegation Lab's existing consent, entitlement and tier-policy teaching app to the approved final UI without changing its mock decision contract, honest Mock/Real disclosure, teaching content or run-fed diagram.

## Acceptance criteria
1. Use only canonical AI-DEMO-Standalone `main` `da1b968c1eb3b4824cc2a685fb261a6a5669a052`; exclude #865/#868/#874. Retained vendored files are byte-equal with refreshed pins; no shared file is edited.
2. Preserve the AirGuard Airlines default and all four vertical packs, Delegation & entitlement / Diagram / Talk track destinations, floating Help, Postman downloads, Present, Reset, Shelf, return navigation, version information and first-use disclosure. Every destination and the complete tool set remains reachable on desktop, compact 900px and phone layouts in light/dark.
3. Preserve consent minting `act={agent}`, gateway actor validation before policy, group denial regardless of scopes, per-workspace live directory flips, tier tool/ceiling enforcement, raw labelled mock hops and the run-fed diagram walkthrough/passports.
4. Keep Real explicitly reserved with no live-gateway data path. Do not configure credentials, contact a tenant or imply live policy behavior. Keep the existing mock disclosure in a banner or modal throughout first-use/reset/mode transitions.
5. Generate only with existing commands, keep generated content stable, and create `docs/FINAL-UI-CONVERSION.md` with honest residual limitations.

## Unhappy paths
- Unconfigured Real remains unavailable and its attempt returns 409 without changing the Mock workspace.
- Rogue actors fail at the gateway; absent group membership and Standard-tier premium writes fail at policy with unchanged reasons and stages.
- A live directory flip affects the next request without re-login; Reset restores only the caller's workspace.
- Failed API/diagram loads report errors without losing navigation; compact navigation does not obscure or remove tools or destinations; the first-use modal traps keyboard input until dismissed. Compact Help/version dialogs retain focus after deferred sheet cleanup, while ordinary Reset/navigation restore Menu focus. A pending `/api/info` keeps the approved inert shell until it resolves, but a failed request leaves all navigation and tools usable while both Mode buttons stay indeterminate and inert. Prove these failure cases failing-first before repair.

## Out of scope
Tenant/Real operations, a new live gateway, new business vertical, Agent-run view, Story mode, recording, Docker/container or k8s edits, dependency upgrades, shared-source edits, submodule pins and unrelated WIP. No merge without separate owner authorization.

## Protected
`server/src/delegation.js`, policy/story/diagram semantics and generated teaching content; API/workspace/trace safety; all existing workflows and refusal meanings; floating Help behavior; raw mock/token labels; AirGuard default; Registry's independent test-only PR.

## Verification plan
Baseline `origin/main` `8cdfec65315f59725ea0f762e040fdf8590fd706` passed 69 server + 114 web + 18 repository/packaging tests on Node 26 after `npm ci` (Air unreachable). Add failing-first app-owned header/navigation and storage-guard regressions before conversion. Re-vendor only from the named canonical source. Rerun full tests, production build, fixed-port doctor, generated stability, pin/static/security checks, production Chromium workflows and responsive matrix, independent exact-head review and fresh draft-PR CI. Owner visual acceptance and merge authorization remain separate.

## Topology and shared-test handling
This lab has **no Agent-run view**. Keep canonical diagram-kit bytes. If the optional Agent-run integration test is incompatible, make it an explicit Vitest todo with a throwing test-only Vite stub; production receives no transform and no Agent-run feature is claimed.
