# Console data preparation

## What and for whom

Prepare delegation-lab-LAB's existing agent-chat run for coordinator-published `ConsoleViews`. The existing shared Agent + Evidence page remains the Details view and the only page wired in this change. This is coordination theatre for the SE engineer: it exposes the same run's evidence, never a separate Console-shaped fixture.

The kit blocker is explicit: `ConsoleViews` is not committed on AI-DEMO-Standalone `main` or `feat/console-views`, so Console wiring is **BLOCKED: kit, ConsoleViews not published**. No hand-built replacement is in scope.

## Acceptance criteria

- A lab adapter returns two or three categorised preset prompts for each core teaching outcome (permit, refusal, owner hold), using the existing scenario text and owned tool names.
- It returns the actual bounded, validated hops and trace context from a chat run, plus no invented model/provider observations.
- It reports the delegated token chain actually retained by this lab (claims, not a JWS), its availability, and its actor chain. It never manufactures raw tokens or invents missing exchange/consent hops.
- Mock and Anthropic-SDK-stubbed Real HTTP route tests prove the adapter follows the same run as the existing Details/Evidence hop list. A mutation test without the server adapter must fail.
- `npm test`, `npm run doctor`, `npm run build`, all three shared-kit pin tests, the existing check scripts, Docker config/boot, and a real-browser check pass.
- An independent `opencode reviewer` reviews the committed diff. A draft PR states the kit blocker and that no Claude review was performed. No merge or live tenant/model call.

## Unhappy paths

- Empty, malformed, absent or wrong-shaped hops do not supply token evidence.
- A delegated exchange with no retained raw access token says so and does not present the lab mock secret as a raw credential.
- A held turn retains its actual record; owner answers do not invent a different run.
- SDK/provider errors retain the existing chat error handling. Real tests use only an in-process SDK constructor and zero network.
- Missing `ConsoleViews` stops only the UI wiring, not the data adapter and regression checks.

## Out of scope

- A Console component, CSS, view-state machine, consumer wrapper or duplicated agent host.
- New Privilege objects, live Real/gateway/tenant checks, provider calls, credentials or deployments.
- Shared-kit changes, pins, merges, publish steps, or changing the Real-live limitation described by the lab.
