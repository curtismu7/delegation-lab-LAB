// What the Help dialog says. Plain, and as hedged as the rest of the lab (rule 2): what was measured, what is simulated, what is UNVERIFIED.
import { AIRLINE } from "../../server/src/brand/airlineBrand.js";

export const helpSections = (brand = AIRLINE.name) => [
  {
    heading: "What this lab is",
    body: [
      `An AI agent at ${brand} (a fictional airline) acts for a consenting passenger. Consent mints a delegated token (sub is the passenger, act={agent} names the actor); the gateway validates the chain; a mock policy decides by directory group entitlement and tier.`,
      "It is the standalone mock of the AI-DEMO2 delegation and entitlement contract (UC1 / UC9 / UC9A / UC21): same decision contract, no real policy engine or tenant."
    ]
  },
  {
    heading: "Measured vs simulated vs UNVERIFIED",
    body: [
      "MEASURED (in AI-DEMO2, not here): the delegated token chain, the group gate and the tier guard were enforced live. The decision contract follows what was enforced there; the $2000 and $50000 tier ceilings here are mock values.",
      "SIMULATED: the delegated token chain, the gateway policy and the entitlement directory are all mock. The directory flip is a mock store — no real directory write happens. Every token and decision value is a labelled demo value.",
      "UNVERIFIED / not claimed: nothing here calls a real gateway, identity provider or tenant. The delegated tokens are mock too."
    ]
  },
  {
    heading: "How to use the page",
    body: [
      `Tabs: Delegation & entitlement, Diagram, Talk track. The default story is ${brand}; the vertical picker switches to the retail, health and finance packs.`,
      "On Delegation & entitlement: pick a scenario from the numbered Scenarios buttons (1 Scenarios, 2 Decision, 3 'Consent & call as the agent' to call the tool yourself, 4 Live directory (UC9A) with 'Flip privileged' and 'Flip premium' buttons, 5 Scenario (decoded)). The scenario titles are the claims: 'UC1: consent mints act={agent}, the get_itinerary read permits', 'ROGUE ACTOR: an unknown agent is refused at the gateway', 'UC9: not in the required group — denied regardless of scopes', 'UC9A: flip the directory entry, the very next call moves', 'UC21: Standard tier cannot invoke the premium issue_refund', 'UC21: promote to Premium — the same call now permits', 'UC21: a $60000 issue_refund exceeds even the Premium ceiling', 'RELAYED: a change made for another passenger is held until they confirm'. Run scenario 8 in Agent chat: the companion approves or declines on the simulated owner device.",
      "Chat users demoUser and premiumUser both start Standard; only an explicit 'Flip premium' action grants premiumTier. Naming premiumUser does not promote them.",
      "Diagram: ReactFlow with Simulate and 'Reset positions and walkthrough'. Top menu: mode toggle, vertical picker, Reset, Presenter (P)."
    ]
  },
  {
    heading: "Mode honesty",
    body: "Mock is the story: fully offline (mock token chain, mock gateway policy, mock directory). Real is owner-run and RESERVED in this build — the toggle reports the configured environment, but no live policy-engine data path is wired yet, and an unconfigured switch is disabled with a how-to tooltip. The segmented control in the toolbar or compact Mode group says Real or Mock."
  },
  {
    heading: "The three ideas, in one line each",
    body: [
      "The group gate: a user outside the required group is denied regardless of scopes; the directory is read on every decision, so a flip moves the very next call.",
      "Tiers expand capability: the premium group unlocks the premium-only tool and raises the ceiling (Standard $2000, Premium $50000), and even Premium is bounded.",
      "The gateway checks the chain first: sub/aud/exp, a non-empty act.sub, the actor on the allow-list, never an upstream audience."
    ]
  }
];
