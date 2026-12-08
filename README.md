# Delegation LAB

Tier: Demo
Repo: https://github.com/curtismu7/delegation-lab-LAB

An AI agent at **PingAir Airlines** (a fictional airline) acts for a passenger who consented once. Consent mints a delegated token (RFC 8693 shape: `sub` is the passenger, `act={agent}` names the actor); the gateway validates the chain (actor allow-list, never an upstream audience); a mock policy then decides by directory group entitlement and tier. This is the standalone mock of the AI-DEMO2 delegation and entitlement contract (UC1 delegated token, UC9 / UC9A group entitlement and the live board, UC21 entitlement tiers): same decision contract, no real policy engine or tenant.

The default story is the airlines pack: the agent reads an itinerary (`get_itinerary`), reads a member profile (`get_member_profile`, group-gated) and issues refunds (`issue_refund`, premium-only, bounded by the tier ceiling). The retail, health and finance packs are still selectable from the vertical picker (or `?vertical=` on `/api/scenarios`); an unknown id falls back to airlines.

The shared brand package is copied unchanged from AI-DEMO-Standalone `shared/brand/` at commit `1f764b44`. A local `customer.config.json` may still override `cast.brand`, as before. To display the new PingAir Airlines default, remove an older airline value from that override (or remove the override); leaving it in place deliberately keeps the colleague's own brand.

Three ideas:

1. **The group gate.** A user outside the required group is DENIED regardless of the token's scopes. The directory is read on EVERY decision: flip a membership and the very next call moves, with no restart and no re-login (UC9 / UC9A).
2. **Tiers expand capability.** Positive least privilege: the premium group unlocks the premium-only `issue_refund` tool and raises the amount ceiling (Standard $2000, Premium $50000). Even Premium is bounded: a $60000 refund is denied with `tier_amount_exceeded` (UC21).
3. **The gateway checks the chain first.** `sub`/`aud`/`exp`, then `act.sub` non-empty, the actor on the allow-list (a rogue agent is refused before the policy is consulted), and `aud` must never name an upstream MCP server.

Honesty note: earlier versions of this README (and the help dialog) described a different story, a money-movement HITL / MFA / CIBA band gate with $300, $600, $150 and $2500 bands. This repo's code never implemented that gate (no `/api/transfer`); the wording was inherited from a sibling lab and has been replaced by what the code does. The only dollar figures here are the UC21 tier ceilings ($2000 and $50000), which are mock values that follow the contract enforced live in AI-DEMO2, not figures checked against a real policy engine here.

Mock + Real (rule 19): Mock is fully offline. Real uses `AI_ANTHROPIC_API_KEY` from this lab's own `.env` to call the configured Anthropic Messages API for chat; the delegation token, gateway and policy remain labelled in-process simulations. Without the key, Real is disabled with a how-to tooltip and `POST /api/mode` answers 409. Agents verify Real with in-process SDK stubs, never a live model or tenant.

This lab includes elkjs 0.12.2 (Eclipse Layout Kernel, https://github.com/kieler/elkjs/tree/0.12.2), used unmodified under the Eclipse Public License 2.0 (https://www.eclipse.org/legal/epl-2.0/).

Scaffold copied from mcp-gateway-lab-LAB (fork rule 4 attribution); every surface here is this lab's own. No cross-repo imports.

Scaffold copied from hitl-mfa-lab-LAB (fork rule 4 attribution); every surface here is this lab's own. No cross-repo imports.

## Run it

- `./scripts/run.sh` — host-run on port 7690 (Node >= 26), opens the browser.
- Docker: `HOST_PORT=7690 docker compose up --build -d` (published on 127.0.0.1 only).
- Through the shared lab-proxy: `https://local.ping-devops.com:8443/delegation-lab/` (never a raw loopback URL).
- Tests: `npm ci && npm test` (server, web and packaging tests).

## Run from a clone

Prerequisites: Node 26 or newer. Docker only if you use the Docker form. Mock mode needs no tenant, no credentials and no settings file.

```
git clone https://github.com/curtismu7/delegation-lab-LAB.git
cd delegation-lab-LAB
npm ci
npm run build
npm run doctor
npm start
```

Open http://127.0.0.1:7690/ (the server serves the built UI itself). `GET http://127.0.0.1:7690/api/health` answers `demo-health/1`. `./scripts/run.sh` does the same steps in one go.

## Ports, and what to do if the port is taken

```
Ports: delegation-lab-LAB listens on 7690 (set with PORT, default 7690).
Port range for this app: 7690-7699.

If the port is taken:
1. Find what is using it:
   lsof -iTCP:7690 -sTCP:LISTEN -n -P
2. If it is an old copy of this app, stop that process: kill <PID>.
3. If it is something else, stop it, or start this app on another port in 7690-7699:
   PORT=<other port> npm start
   (Docker: HOST_PORT=<other port> docker compose up --build -d)
4. Do not use 8080, 5173, 3900, 4000, 4400, 4510, 4600-4601, 4840, 18080, 19080 or 19090.
```

`npm run doctor` reports a port that is taken or outside 7690-7699.

## Scenarios

1. **UC1: consent mints act={agent}, the `get_itinerary` read permits** — the chain validates and the entitled read permits, fully attributable.
2. **ROGUE ACTOR: an unknown agent is refused at the gateway** — act.sub is not on the allow-list; the policy is never consulted.
3. **UC9: not in the required group, denied regardless of scopes** — a `get_member_profile` call by a user outside the group.
4. **UC9A: flip the directory entry, the very next call moves** — the identical call denies, then permits after the flip.
5. **UC21: Standard tier cannot invoke the premium `issue_refund`** — a distinct `tier_tool_not_allowed` reason.
6. **UC21: promote to Premium, the same call now permits** — adding `premiumTier` expands the tools and raises the ceiling.
7. **UC21: a $60000 `issue_refund` exceeds even the Premium ceiling** — `tier_amount_exceeded`.
8. **RELAYED: a change made for another passenger is held until they confirm** — run this one in Agent chat: `companionUser` approves or declines on the simulated owner device.

## Surface

- `POST /api/consent` — mint the delegated token (mock). `POST /api/tool` — the gated tool call: 401 = refused at the gateway, 403 = policy DENY, 200 = PERMIT, 202 = owner HOLD (the decision, reason, tier and W3C-traceparent hops are the answer). Without a `tool` the airline read tool is used. `POST /api/hold/:id` with `{ approve, as }` answers a pending hold only as its owner.
- `GET /api/directory`, `POST /api/directory/flip` — the live directory board (per workspace).
- `GET /api/scenarios` (optional `?vertical=`) — the story as data. `GET /api/diagram` — the diagram-studio data. `GET /api/runs`, `POST /api/reset`, `GET /api/info`, `POST /api/mode` (409 when Real is unconfigured), `GET /api/health` — `demo-health/1`.
- Workspaces: every visitor carries an `X-Workspace` id; Reset clears only that workspace.

Safety: loopback Host check (+ `LAB_ALLOWED_HOSTS` behind the lab-proxy), same-origin writes, no outbound network, bounded payloads, `nosniff`, read-only container fs, non-root. The demo OTP and every decision value are labelled demo values. See `docs/safety.md` and `docs/talk-track.md` (generated from the same data the UI reads).

## Postman collection

`postman/delegation-lab.postman_collection.json` drives the story without the UI: directory and scenarios, consent (mints the delegated token and chains it into the gate), the tokenless negative, a permitted tool call (Standard tier ceiling), decision runs and reset. Its requests name no brand, so the airline default needs no change to the spec; the collection is regenerated from `postman/spec.json` and comes out byte-identical. It needs no environment — everything is an in-process labelled simulation.

```
node ../../shared/postman/generator.mjs --spec postman/spec.json            # regenerate (never hand-edit the output)
npx newman run postman/delegation-lab.postman_collection.json
```
