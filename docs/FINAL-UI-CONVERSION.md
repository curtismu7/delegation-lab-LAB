# Final UI conversion: delegation-lab-LAB

Date: 2026-12-02

Canonical source: AI-DEMO-Standalone `main` `da1b968c1eb3b4824cc2a685fb261a6a5669a052`; open #865/#868/#874 deltas deliberately excluded.

Classification: compact teaching lab · agent run **none** · business verticals **four, AirGuard Airlines default** · Story mode **none** · video take/e2e **none**.

State: **LOCAL IMPLEMENTATION AND VERIFICATION COMPLETE; independent exact-head review, fresh CI and explicit owner visual acceptance remain required. Draft, unmerged.**

- [x] **B0 — Scope and preservation.** Based on `8cdfec65315f59725ea0f762e040fdf8590fd706` in the isolated `final-ui/delegation-convert` worktree. Consent, all seven permit/deny scenarios, live directory flips, tier/tool/ceiling decisions, four vertical casts, run-fed diagram, Talk track, floating Help, Present, Reset, return navigation, version, Postman and Shelf remain. Gateway actor validation still precedes policy; membership is read on every decision. No tenant, live gateway, deployment, container, submodule pin or shared-source change.
- [x] **B1 — Canonical files and palette.** Fifteen production/test file comparisons (standalone-ui, th-bridge, TopMenu + CSS + ReleaseNotes, ModeModal + CSS + test, floating-dialog CSS and the five diagram-kit files) are byte-equal to the named canonical revision; the canonical directory also has animation/ and controls/ subdirectories used by features outside this lab's retained diagram contract; they were not imported. Pins were refreshed, including floating-dialog's CSS pin and TopMenu's previously omitted CSS pin. App CSS uses the shared scale/palette; the now-unused legacy `tokens.css` is not imported. No shared file was hand-edited.
- [x] **B2 — Header and compact navigation.** Shared TopMenu owns View, Present, Talk-track control, Help, version, Reset, Shelf, Postman and mode/vertical controls. All three destinations remain inline on wide screens; compact widths have a Menu sheet with the destinations, Mode, Vertical, Postman and return control. Phone Tools remain reachable. View selections persist and blocked storage falls back without breaking the current session. Browser Back/Forward and modified link clicks retain native behavior. The presenter P shortcut is guarded against typing and open dialogs.
- [x] **B3 — Honest Mock / reserved Real.** The first-use modal retains the simulated-chain,gateway,policy,directory disclosure; no persistent badge replaces it. Unconfigured Real is disabled and explicitly labelled reserved, not as a working policy path. The existing 409 behavior and mock-only workspace remain unchanged. Browser checks confirmed no tenant or unexpected external requests; the two raw-GitHub Postman requests were intentionally fulfilled locally by the harness.
- [x] **B4 — Diagram and teaching workflows.** The run-fed graph retains the actual seven steps, graph nodes, diagram passports and expandable details. Only the wrapper class changed to `.tl-track__now` to avoid a canonical contract collision. Talk-track source/generated content and Help teaching sections are unchanged.
- [x] **B6/B7 — Inapplicable surfaces.** No Agent-run view, Story, recording or video was added. Canonical `diagramKit.test.js` is byte-identical; only the inapplicable Agent-run integration case is an explicit Vitest todo, with a throwing test-only Vite import stub. Production receives no transform and no topology claim.
- [x] **Failing-first regressions.** The header/tool/sheet regression initially failed against the old shell (missing shared tools and compact destinations); conversion made it pass. The storage regression initially surfaced a missing initialization guard; current-default synchronization was corrected and the test now also exercises blocked writes. The optional canonical run-topology test initially failed module resolution; the scoped test-only stub/todo retained its bytes honestly.
- [x] **B8 — Local automated evidence.** The Air remained unreachable (`air-test` exit 3), so the documented local Node `v26.8.2` fallback was used.
  - `npm test`: **69 server + 135 web + 18 packaging = 222 passing and one explicit optional topology todo** across 12 web files.
  - `npm run build`: **230 modules**, `index-DWx2iBVa.css`, `index-m2oNFhVf.js`. Talk track, content pack and Postman generation produce no tracked drift.
  - Fifteen canonical byte comparisons, pin checks (including floating-dialog), canonical standalone-ui/hash, CSS scan, enforced UI patterns (**4 pages clean**), no-AI-attribution, gitleaks and `git diff --check` pass. JsonPane T5/S1 and other legacy report-only advisories are not silently changed.
  - Doctor's content/mode/bind/netguard and `port-free` checks pass at `PORT=7693`. Newman passed **9/9 assertions** at isolated `PORT=7694`; its listener was stopped.
  - General conformance reports **25 passes and one known pre-existing failure**: GatewayTrace is not vendored in this lab. TopMenu's pin failure was repaired with its CSS pin; no unrelated GatewayTrace feature was added.
- [x] **B9 — Production browser evidence.** The isolated Mock-only server serves the production bundle on internal `127.0.0.1:7691`; no tenant, real policy, Docker or deployment was used. Owner-facing URLs still use the lab-proxy hostname.
  - **177/177 checks and sixteen cells**: 375/768/1280/1600px × light/dark × Small/Large. Zero captured JavaScript errors and no horizontal overflow. All destinations and every compact-sheet control were exercised in each cell, not just rendered.
  - Consent, seven scenarios, group removal/restoration, long identity, all verticals, run-fed diagram, Talk track, Presenter, Help, version, Reset, disabled Real and both Postman downloads were covered. View persistence, dialog-shortcut guards and expected 401/403 refusal paths were exercised. The raw gateway/policy messages were not treated as JavaScript failures.
  - Desktop/phone/diagram screenshots were visually inspected; images and machine-readable evidence are outside the repo at `/private/var/folders/mr/z8wwjmr13c30csw2p9btb1q00000gp/T/opencode/delegation-browser/`.
- [ ] **B10/B11 — Review and publication.** Independent exact-head review, fresh CI and explicit owner visual acceptance remain. No merge, deployment, tenant/Real operation or shared/submodule change is authorized by this record.

## Parked / limits

1. Owner visual acceptance remains. Large-text desktop headers measure **69px** in the sixteen-cell matrix, above a 64px target; no canonical TopMenu edit was made to hide that difference.
2. One optional Agent-run topology todo; no such feature exists in Delegation.
3. Chromium checks are not Safari/device/screen-reader certification. No Real or tenant path was exercised.
4. Legacy report-only CSS/JsonPane advisories and the unused legacy token file remain out of this scoped conversion; the unused token file is no longer imported.
5. The conversion handbook was not modified. No repeated shared defect was established; the scoped local storage and `.tl-track__now` name are app-owned.
