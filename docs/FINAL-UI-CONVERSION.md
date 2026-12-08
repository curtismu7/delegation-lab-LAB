# Final UI conversion: delegation-lab-LAB

Date: 2026-12-08. This record supersedes the completed #39/#41 conversion history for the Agent + Evidence change on `feat/agent-evidence`.

Canonical kit source: AI-DEMO-Standalone `ae6cd2e77b0a3d2387af316bfaa48faf46d0c8b8`. The separate Console PR #44 and its worktree remain untouched. **Console: waiting for the shared kit.** Agent + Evidence is the root/details view until shared ConsoleViews is available; explicit `#agent`, `#gate`, `#diagram`, `#talk`, and scenario deep links remain supported.

## Scope and preservation

- [x] Shared AgentColumn, EvidenceColumn, AgentRunLayout, five evidence views, step detail, placement controls, intro and explainer.
- [x] Gateway chain validation remains before group/tier/owner policy; directory membership is read on every decision.
- [x] Tool, Chat and Hold follow `runningMode`; a held Real call can be answered after switching to Mock. The complete validated token claims are retained through hold/answer while Real evidence redacts the carrier token.
- [x] One canonical ShellBar and shared phone-sheet Reset bridge. Successful Reset denies a live hold before clearing. Lab-owned failure handling retains the visible run/conversation and bounded shown-text session storage.
- [x] No live tenant/model calls, new credentials, Privilege objects, deployment, shared proxy edit, or vendored implementation edit.

## Local verification (Air unavailable; sequential Node 26.8.2 fallback)

- `npm test`: **111 server; 999 web passed + 1 intentional todo; 23 scripts; zero failures**.
- `npm run build`: **574 modules transformed**, production build passed. The bundle-size warning remains.
- `npm run doctor`: **14/14 checks passed**, including Mock/bind/story/diagram/netguard/tenant/port checks.
- Pin-scoped `check-agent-standard.mjs` at `ae6cd2e`, `--lab <worktree> --enforce`: **criteria 24–28 PASS** for the one lab. Scoped `check-pins.sh <worktree>`: **ten kit pins PASS**. `scripts/check-hops.mjs`: permit/gateway/policy-deny hop shapes valid. Current shared `1f25513c` was independently observed to FAIL its unknown-version checks against this older pinned kit, plus CSS/cursor checks; the exact historical kit remains unchanged per the handoff. Unscoped fleet scans also traverse unrelated delegated worktrees and are not branch evidence.
- Shared standalone-ui hash, no-AI-attribution, gitleaks, and the forbidden-string history scan pass (**0 forbidden matches; gitleaks no leaks**). Shelf-link scanner reports SKIP because this app uses CompactTopMenu rather than a direct TopMenu tag.
- `npm run e2e`: **NOT AVAILABLE — `Missing script: "e2e"`**. This is not an end-to-end-suite pass.
- UI-pattern scan remains **NOT GREEN**: no `h1` on the pages, VerifyMark 12.8/11.2px type, and a kit 3px side stripe. CSS scan remains **NOT GREEN**: canonical evidence/agent-run `prefers-color-scheme` and kit `!important` findings, plus legacy unused `tokens.css` and token advisories. These were disclosed rather than editing pinned kits or rewriting unrelated legacy styling.
- Docker Mock smoke: image `delegation-agent-evidence-proof:20261208-final` built; the owned proof container serves `demo-health/1`, ready/offline, and `source: mock`, `realAvailable: false`. Its own health command exits 0. The built `branding/ping-logo.png` is a valid 512×512 PNG.
- Mutation evidence: removing the reset-storage restoration makes its focused regression fail; restoring it passes. Mutating selected-mode resolution made all six focused Real tests fail. Regression tests cover bidirectional mode, masked/raw tokens and structured HTTP method/URL/status.

## Production Chromium evidence (owned direct proof container, Mock)

Screenshots and logs: `/private/var/folders/mr/z8wwjmr13c30csw2p9btb1q00000gp/T/opencode/delegation-agent-evidence/`.

- 1600px light and dark: all five views, Decision in step detail, decoded nonempty token evidence with issuer, scope, issue/expiry times, HTTP request `POST /mcp/tool`, and response `200`; float/dock preserves the run. All four tabs remain reachable.
- 375px light and dark: phone sheet navigation/theme controls and all five views work. Fresh-load Topology and Flow contain their nodes; zero captured page errors and no page-level horizontal overflow. Captures were inspected.
- Waiting/completed states show the official Ping mark; a docked hold clears the waiting spinner. Successful Start over denies the hold and clears server/workspace evidence.
- Injected failed server Reset preserves the visible conversation/evidence and bounded shown-text storage. The kit nevertheless announces “Started over” immediately, contradicting the app's failure announcement.
- Injected failed hold denial followed by a second Reset reproduces the pinned-kit retry defect: the second Reset skips denial and clears the run while denial is unavailable.
- **Known resize failure:** after a desktop-to-375px resize, mounted Topology leaves both outer nodes **40.5px outside** its panel. A fresh phone load contains the nodes. `TopologyView` remains canonical and unchanged.

## Independent review

Final application candidate patch SHA-256 `a2a9ea124da62493890bb85e35e2c5069b81772493e12ae77c0eba2be7742c31` was independently re-reviewed by opencode reviewer `ses_da8c0cab8ffeScqRtDSeQiGTAy`: **APPROVE — lab-owned diff**, no new lab-owned correctness/regression defect. That review was static, not independent test execution. It confirmed two moderate canonical-kit Reset findings above. Exact documentation-only delta SHA-256 `b591265a247aaf927b8e361cca70ca6bedfaea5927f20ed96ff98a11a886ecdf` was independently reviewed by `ses_da8b1850cffd5XRkm6s5Y30VJX`: **APPROVE**, implementation bytes unchanged. This very short checker-clarification paragraph is outside those hashes; the committed patch was checked against them before publication.

## Real check — owner required (or explicit waiver)

Real: wired and stub-tested (**6 Real tests**) | **BLOCKED: owner live check or waiver**.

- Doors for the owner: **none**.
- Environment variable: `AI_ANTHROPIC_API_KEY` in the lab's own `.env`; never print or commit its value. No gateway, tenant, door or key is used by the delegation engine.
- Owner-only live checks: select Real; submit **Show my itinerary** → PERMIT with redacted token evidence and HTTP request/response details; submit **Give me the member profile details** → DENY without fabricated success; submit **Change my companion's meal request to vegetarian** → HOLD, then owner approval/denial as appropriate. Test Reset on the hold and verify its denial before clearing. Switch modes without restarting.
- Stubbed tests prove allowed/refused/held outcomes, Real token redaction, reset and restricted upstream access. They do not establish the live provider/network path.

## Integration limits / not ready for an unconditional whole-standard claim

1. The pinned Reset announcement and failed-denial retry behavior require canonical kit repair and re-vendoring. Do not repeatedly press Reset after a failed denial.
2. The Topology mounted-resize defect requires canonical kit repair. Fresh phone rendering is correct; resize after loading is not.
3. `https://local.ping-devops.com:8443/delegation-lab/branding/ping-logo.png` currently returns proxy/shelf HTML. A shared proxy prefix route is required, but was not authorized. Browser verification used the direct proof port with `Host: delegation-lab.local.ping-devops.com`.
4. Chromium is not Safari/device/screen-reader certification. No live Real check has been performed.
5. This record does not claim UI-pattern/CSS/e2e or all future Console requirements pass. The PR remains unmerged pending owner review and the Real check/waiver; canonical repairs and proxy integration are separate work.
