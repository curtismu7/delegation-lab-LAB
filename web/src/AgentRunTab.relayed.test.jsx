// Scenario 8: the agent column holds a relayed change for its owner. The buttons answer the
// workspace's hold, not the model, and the held hops continue into the final dispatch/refusal.
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import AgentRunTab from "./AgentRunTab.jsx";
import { buildHops, newTrace } from "../../server/src/trace.js";
import { hopsOf } from "../../server/src/hopsOf.js";
import { VERTICALS } from "../../server/src/cast.js";

const HELD = {
  decision: "HOLD", stage: "policy", code: "owner_confirmation_required",
  reason: "companionUser must confirm on their own device (simulated).",
  hold: { id: "hold-1", owner: "companionUser" }, requestedBy: "demoUser",
  hops: [{ n: 1, from: "authz", to: "agent", label: "Ask companionUser", traceparent: `00-${"a".repeat(32)}-${"1".repeat(16)}-01`, request: "owner", response: "WAITING" }],
  hopsDemo: [
    { n: 1, from: "policy", to: "mcp", label: "HOLD: the change for companionUser is not dispatched", title: "Held", kind: "tool-held", verdict: "held", mock: true, traceparent: `00-${"a".repeat(32)}-${"1".repeat(16)}-01`, request: { body: "HOLD meal" }, response: { body: "HELD" } },
    { n: 2, from: "authz", to: "agent", label: "Ask companionUser to approve on their own device", title: "Ask companionUser to approve on their own device", kind: "ciba-authorize", verdict: "held", mock: true, traceparent: `00-${"a".repeat(32)}-${"2".repeat(16)}-01`, request: { body: "owner" }, response: { body: "WAITING" } },
  ],
};
// This is the actual server hopsOf output, not a shortened UI fixture.
const serverHeld = () => {
  const trace = newTrace(null);
  const hops = buildHops({ trace, cast: VERTICALS.airlines, stage: 'policy-hold', code: 'owner_confirmation_required', reason: 'companionUser must confirm on their own device (simulated).', tool: 'update_meal_request', amount: null, tier: 'Standard', user: 'demoUser', act: { sub: 'demo-agent' }, groups: ['privileged'], owner: 'companionUser' });
  const raw = { decision: 'HOLD', stage: 'policy', code: 'owner_confirmation_required', reason: 'companionUser must confirm on their own device (simulated).', tool: 'update_meal_request', tier: 'Standard', groups: ['privileged'], requestedBy: 'demoUser', hold: { id: 'hold-1', owner: 'companionUser' }, hops };
  return { ...raw, hopsDemo: hopsOf(raw) };
};

async function choosePrompt(text) {
  const picker = screen.getByTestId("wtt-select");
  const value = within(picker).getByRole("option", { name: text }).value;
  fireEvent.change(picker, { target: { value } });
  // This lab's picker fills the composer, then the visitor submits it.
  fireEvent.click(screen.getByTestId("composer-send"));
}

const finalRun = (approve) => ({
  ...HELD, decision: approve ? "PERMIT" : "DENY", code: approve ? "owner_confirmed" : "owner_declined",
  reason: approve ? "companionUser confirmed the relayed change." : "companionUser declined the relayed change.",
  confirmedBy: "companionUser", requestedBy: "demoUser",
  hopsDemo: [...HELD.hopsDemo.map((hop) => hop.kind === "ciba-authorize" ? { ...hop, verdict: "ok" } : hop),
    { n: 3, from: "agent", to: "authz", label: `Owner answered: companionUser ${approve ? "approved" : "declined"}`, title: "CIBA approved", kind: "ciba-poll", verdict: approve ? "ok" : "deny", mock: true, traceparent: `00-${"a".repeat(32)}-${"3".repeat(16)}-01`, request: { body: "answer" }, response: { body: approve ? "APPROVED" : "DECLINED" } },
    { n: 4, from: "authz", to: approve ? "mcp" : "agent", label: approve ? "PERMIT after owner confirmation: dispatch the relayed change" : "DENY: companionUser declined the relayed change", title: approve ? "Tool" : "Refused", kind: approve ? "tool-dispatched" : "tool-refused", verdict: approve ? "ok" : "deny", mock: true, traceparent: `00-${"a".repeat(32)}-${"4".repeat(16)}-01`, request: { body: "dispatch" }, response: { body: approve ? "PERMIT" : "DENY" } },
  ],
});

async function setup(approve, answerRun = null) {
  const calls = [];
  let resolveAnswer;
  globalThis.fetch = vi.fn((url, opts = {}) => {
    calls.push({ url, opts });
    const answered = answerRun || finalRun(approve);
    if (String(url).includes("/api/chat")) return Promise.resolve({ ok: true, status: 200, json: async () => ({ hold: HELD.hold, run: HELD }) });
    if (String(url).endsWith("/api/hold")) return Promise.resolve({ ok: true, status: 200, json: async () => ({ hold: { id: "hold-1", owner: "companionUser", requester: "demoUser" } }) });
    if (String(url).includes("/api/hold/hold-1")) return new Promise((resolve) => { resolveAnswer = () => resolve({ ok: true, status: 200, json: async () => ({ run: answered, ...answered, hold: null }) }); });
    return Promise.reject(new Error(`unexpected ${url}`));
  });
  render(<AgentRunTab />);
  await screen.findByTestId("agent-run");
  await choosePrompt("Change my companion's meal request to vegetarian");
  await screen.findByTestId("owner-approval");
  return { calls, resolveAnswer: () => resolveAnswer() };
}

describe("scenario 8 owner confirmation", () => {
  beforeEach(() => { window.sessionStorage.setItem("gcl.workspace", "ui-relayed"); });

  it("HOLD disables both owner buttons in flight, then Approve carries the owner and completes PERMIT", async () => {
    const { calls, resolveAnswer } = await setup(true);
    expect(screen.getByText("Simulated owner device")).toBeTruthy();
    expect(screen.getByTestId("verdict-banner")).toHaveTextContent("WAITING FOR APPROVAL");
    const approve = screen.getByRole("button", { name: "Approve as companionUser" });
    const decline = screen.getByRole("button", { name: "Decline as companionUser" });
    fireEvent.click(approve);
    expect(approve.disabled).toBe(true);
    expect(decline.disabled).toBe(true);
    const answer = calls.find((call) => String(call.url).includes("/api/hold/hold-1"));
    expect(answer.opts.headers["x-workspace"]).toBe("ui-relayed");
    expect(JSON.parse(answer.opts.body)).toEqual({ approve: true, as: "companionUser" });
    resolveAnswer();
    await waitFor(() => expect(screen.getAllByTestId("turn-answer-text").at(-1)).toHaveTextContent("companionUser confirmed"));
    await waitFor(() => expect(screen.queryByTestId("owner-approval")).toBeNull());
    expect(screen.getByTestId("verdict-banner")).toHaveTextContent("ALLOWED");
    expect(screen.getByTestId("turn-governance")).toHaveTextContent("PERMIT");
    expect(screen.getByTestId("turn-governance")).not.toHaveTextContent("HOLD");
    expect(screen.getByTestId("owner-record")).toHaveTextContent("Requested bydemoUser");
    expect(screen.getByTestId("owner-record")).toHaveTextContent("Confirmed bycompanionUser");
    expect(screen.getByTestId("row-3")).toHaveTextContent("CIBA approved");
    expect(screen.getByTestId("row-4")).toBeVisible();
    expect(screen.getByTestId("evidence-count")).toHaveTextContent("4 of 4 hops");
    expect(screen.getByTestId("now-announce").textContent).not.toContain("Waiting HOLD");
  });

  it("Decline ends DENY owner_declined and preserves the held evidence", async () => {
    const { resolveAnswer } = await setup(false);
    fireEvent.click(screen.getByRole("button", { name: "Decline as companionUser" }));
    resolveAnswer();
    await waitFor(() => expect(screen.getByTestId("turn-answer-text")).toHaveTextContent("companionUser declined"));
    expect(screen.getByTestId("verdict-banner")).toHaveTextContent("REFUSED");
    expect(screen.getByTestId("row-3")).toHaveTextContent("CIBA approved");
    expect(screen.getByTestId("row-4")).toHaveTextContent("Refused");
    expect(screen.getByTestId("evidence-count")).toHaveTextContent("4 of 4 hops");
    expect(screen.getAllByText(/Ask companionUser/).length).toBeGreaterThan(0);
  });

  it.each([
    ["the model's text answer", "I cannot approve this for the owner; companionUser must respond."],
    ["a hold_pending error answer", "Another owner confirmation is already waiting."],
  ])("A run-less response (%s) keeps the held run and owner card", async (_case, reply) => {
    await setup(true);
    globalThis.fetch = vi.fn((url) => {
      if (String(url).includes("/api/chat")) return Promise.resolve({ ok: true, status: 200, json: async () => ({ mode: "real", reply, steps: [] }) });
      return Promise.reject(new Error(`unexpected ${url}`));
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Message the agent" }), { target: { value: "Approve it for them" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(screen.getAllByTestId("turn-answer-text").at(-1)).toHaveTextContent(reply));
    expect(screen.getByTestId("owner-approval")).toBeVisible();
    expect(screen.getByTestId("verdict-banner")).toHaveTextContent("WAITING FOR APPROVAL");
    expect(screen.getByTestId("owner-record")).toHaveTextContent("Requested bydemoUser");
    expect(screen.getAllByTestId("turn-answer-text").at(-1)).not.toHaveTextContent("undefined");
  });

  it("Start over preserves the run when hold denial fails; reset is never called", async () => {
    const onReset = vi.fn(async () => true);
    globalThis.fetch = vi.fn((url) => {
      if (String(url).includes("/api/chat")) return Promise.resolve({ ok: true, status: 200, json: async () => ({ hold: HELD.hold, run: HELD }) });
      if (String(url).endsWith("/api/hold")) return Promise.resolve({ ok: true, status: 200, json: async () => ({ hold: HELD.hold }) });
      if (String(url).endsWith("/api/hold/hold-1")) return Promise.resolve({ ok: false, status: 503, json: async () => ({ message: "The owner device could not answer." }) });
      throw new Error(`unexpected ${url}`);
    });
    render(<AgentRunTab onReset={onReset} />);
    await screen.findByTestId("agent-run");
    await choosePrompt("Change my companion's meal request to vegetarian");
    await screen.findByTestId("owner-approval");
    fireEvent(window, new CustomEvent("lab:top-menu-reset"));
    await waitFor(() => expect(screen.getByTestId("start-over-note")).toHaveTextContent("could not be denied"));
    expect(onReset).not.toHaveBeenCalled();
    expect(screen.getByTestId("owner-approval")).toBeVisible();
    expect(screen.getByTestId("evidence-count")).toHaveTextContent("2 of 2 hops");
    const denied = globalThis.fetch.mock.calls.find(([url]) => String(url).endsWith("/api/hold/hold-1"));
    expect(JSON.parse(denied[1].body)).toEqual({ approve: false, as: "companionUser" });
  });

  it("renders the server's real six-hop HOLD through tool-held and owner request, beside the chips", async () => {
    globalThis.fetch = vi.fn((url) => {
      if (String(url).includes("/api/chat")) return Promise.resolve({ ok: true, status: 200, json: async () => ({ hold: { id: "hold-1", owner: "companionUser" }, run: serverHeld() }) });
      return Promise.reject(new Error(`unexpected ${url}`));
    });
    render(<AgentRunTab />);
    await screen.findByTestId("agent-run");
    await choosePrompt("Change my companion's meal request to vegetarian");
    await screen.findByTestId("owner-approval");
    expect(screen.getByTestId("wtt-select")).toBeVisible();
    expect(within(screen.getByTestId("wtt-select")).getByRole("group", { name: "Try a case that stops" })).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("evidence-count")).toHaveTextContent("6 of 6 hops"));
    expect(screen.getByTestId("row-5")).toHaveTextContent("Held · held");
    expect(screen.getByTestId("row-6")).toHaveTextContent("CIBA request · held");
    fireEvent.click(screen.getByTestId("row-6"));
    expect(await screen.findByTestId("step-detail")).toHaveTextContent("Ask companionUser");
    expect(screen.getByTestId("agent-status")).toHaveTextContent("Waiting for approval");
    expect(screen.getByTestId("now-line")).toHaveTextContent("Waiting");
    expect(screen.getByTestId("now-line")).toHaveTextContent("companionUser");
    expect(screen.getByTestId("now-line")).not.toHaveTextContent("Stopped");
    expect(screen.getByTestId("now-line")).not.toHaveTextContent("a hold: the run ends here");
    fireEvent.change(screen.getByTestId("composer-input"), { target: { value: "unrelated text" } });
    expect(screen.getByRole("button", { name: "Send" })).not.toHaveAttribute("aria-disabled", "true");
  });

  it("A: shows the owner card on a Real turn whose last run is PERMIT after creating a hold, then appends the owner reply", async () => {
    globalThis.fetch = vi.fn((url) => {
      if (String(url).includes("/api/chat")) return Promise.resolve({ ok: true, status: 200, json: async () => ({ mode: "real", hold: { id: "hold-1", owner: "companionUser", requester: "demoUser" }, run: { decision: "PERMIT", stage: "policy", code: "allowed", reason: "The itinerary is available.", hops: [], hopsDemo: [] } }) });
      if (String(url).includes("/api/hold/hold-1")) return Promise.resolve({ ok: true, status: 200, json: async () => ({ run: finalRun(true), ...finalRun(true), hold: null }) });
      return Promise.reject(new Error(`unexpected ${url}`));
    });
    render(<AgentRunTab />);
    await screen.findByTestId("agent-run");
    await choosePrompt("Change my companion's meal request to vegetarian");
    expect(await screen.findByTestId("owner-approval")).toBeVisible();
    expect(screen.getByRole("button", { name: "Approve as companionUser" })).toBeEnabled();
    expect(screen.getByTestId("wtt-select")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Approve as companionUser" }));
    await waitFor(() => expect(screen.getAllByTestId("turn-answer-text").at(-1)).toHaveTextContent("companionUser confirmed"));
    await waitFor(() => expect(screen.queryByTestId("owner-approval")).toBeNull());
  });

  it("C: restores an existing server hold on mount and after reload-style hold_pending errors, then appends the owner reply", async () => {
    globalThis.fetch = vi.fn((url) => {
      if (String(url).endsWith("/api/hold")) return Promise.resolve({ ok: true, status: 200, json: async () => ({ hold: { id: "hold-1", owner: "companionUser", requester: "demoUser" } }) });
      if (String(url).includes("/api/chat")) return Promise.resolve({ ok: false, status: 409, json: async () => ({ error: "hold_pending", message: "Another owner confirmation is already waiting." }) });
      if (String(url).includes("/api/hold/hold-1")) return Promise.resolve({ ok: true, status: 200, json: async () => ({ run: finalRun(true), ...finalRun(true), hold: null }) });
      return Promise.reject(new Error(`unexpected ${url}`));
    });
    render(<AgentRunTab />);
    expect(await screen.findByTestId("owner-approval")).toBeVisible();
    expect(screen.getByTestId("agent-status")).toHaveTextContent("Waiting for approval");
    fireEvent.change(screen.getByRole("textbox", { name: "Message the agent" }), { target: { value: "Change my companion's meal request to vegetarian" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(screen.getByTestId("chat-error")).toHaveTextContent("Another owner confirmation"));
    expect(screen.getByTestId("owner-approval")).toBeVisible();
    expect(screen.getByTestId("turns")).toHaveTextContent("Another owner confirmation");
    fireEvent.click(screen.getByRole("button", { name: "Approve as companionUser" }));
    await waitFor(() => expect(screen.getAllByTestId("turn-answer-text").at(-1)).toHaveTextContent("companionUser confirmed"));
    await waitFor(() => expect(screen.queryByTestId("owner-approval")).toBeNull());
  });

  it("restores a pending hold on mount with a non-zero resetSignal", async () => {
    globalThis.fetch = vi.fn((url) => {
      if (String(url).endsWith("/api/hold")) return Promise.resolve({ ok: true, status: 200, json: async () => ({ hold: { id: "hold-1", owner: "companionUser", requester: "demoUser" } }) });
      if (String(url).endsWith("/api/runs")) return Promise.resolve({ ok: true, status: 200, json: async () => ({ runs: [] }) });
      return Promise.reject(new Error(`unexpected ${url}`));
    });
    render(<AgentRunTab resetSignal={1} />);
    expect(await screen.findByTestId("owner-approval")).toBeVisible();
    expect(screen.getByTestId("turns")).toHaveTextContent("Waiting for companionUser");
  });

  it("re-reads the workspace after a 502 without hold when mount initially had no hold", async () => {
    let chatFailed = false;
    globalThis.fetch = vi.fn((url) => {
      if (String(url).includes("/api/chat")) {
        chatFailed = true;
        return Promise.resolve({ ok: false, status: 502, json: async () => ({ error: "bad_gateway", message: "The model could not answer." }) });
      }
      if (String(url).endsWith("/api/hold")) return Promise.resolve({ ok: true, status: 200, json: async () => ({ hold: chatFailed ? { id: "hold-1", owner: "companionUser", requester: "demoUser" } : null }) });
      return Promise.reject(new Error(`unexpected ${url}`));
    });
    render(<AgentRunTab />);
    await screen.findByTestId("agent-run");
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId("owner-approval")).toBeNull();
    await choosePrompt("Change my companion's meal request to vegetarian");
    await waitFor(() => expect(screen.getByTestId("chat-error")).toHaveTextContent("The model could not answer"));
    expect(await screen.findByTestId("owner-approval")).toBeVisible();
  });

  it("keeps the pending owner card when another prompt produces a different run, then approves the original hold", async () => {
    const { calls, resolveAnswer } = await setup(true);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn((url, opts) => {
      if (String(url).includes("/api/chat")) return Promise.resolve({ ok: true, status: 200, json: async () => ({ hold: { id: "hold-1", owner: "companionUser" }, run: { decision: "PERMIT", stage: "policy", code: "allowed", reason: "The itinerary is available.", hops: [], hopsDemo: [{ ...HELD.hopsDemo[0], title: "Tool", kind: "tool-dispatched", verdict: "ok", label: "PERMIT: dispatch itinerary" }] } }) });
      return originalFetch(url, opts);
    });
    await choosePrompt("Show my itinerary");
    await waitFor(() => expect(screen.getAllByTestId("turn-answer-text").at(-1)).toHaveTextContent("The itinerary is available"));
    expect(screen.getByTestId("owner-approval")).toBeVisible();
    expect(screen.getByTestId("now-line")).not.toHaveTextContent("Waiting");
    fireEvent.click(screen.getByRole("button", { name: "Approve as companionUser" }));
    await waitFor(() => expect(calls.some((call) => String(call.url).includes("/api/hold/hold-1"))).toBe(true));
    resolveAnswer();
    await waitFor(() => expect(screen.queryByTestId("owner-approval")).toBeNull());
    expect(screen.getByTestId("turns")).toHaveTextContent("Change my companion's meal request to vegetarian");
  });

  it("clears the owner card when Mock Reset clears the server hold", async () => {
    await setup(true);
    globalThis.fetch = vi.fn((url) => {
      if (String(url).includes("/api/chat")) return Promise.resolve({ ok: true, status: 200, json: async () => ({ hold: null, reply: "Reset: the pending change was DENY reset_while_held." }) });
      return Promise.reject(new Error(`unexpected ${url}`));
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Message the agent" }), { target: { value: "reset" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(screen.queryByTestId("owner-approval")).toBeNull());
    expect(screen.getByTestId("wtt-select")).toBeVisible();
  });

  it("Approval after requester-group removal completes DENY evidence and updates the run record", async () => {
    const revoked = {
      ...HELD, decision: "DENY", stage: "policy", code: "group_entitlement",
      reason: "demoUser is no longer in the required privileged group (simulated).",
      confirmedBy: "companionUser", tier: "Standard", groups: [],
      hopsDemo: [...HELD.hopsDemo,
        { n: 3, from: "agent", to: "authz", label: "Owner answered: companionUser approved on their own device (simulated)", title: "CIBA approved", kind: "ciba-poll", verdict: "deny", mock: true, traceparent: `00-${"a".repeat(32)}-${"3".repeat(16)}-01`, request: { body: "answer" }, response: { body: "APPROVED\ngroup_entitlement" } },
        { n: 4, from: "authz", to: "agent", label: "DENY: approval revalidation refused the relayed change", title: "Refused", kind: "tool-refused", verdict: "deny", mock: true, traceparent: `00-${"a".repeat(32)}-${"4".repeat(16)}-01`, request: { body: "refuse update_meal_request" }, response: { body: "HTTP/1.1 403\nDENY: group_entitlement" } },
      ],
    };
    const { resolveAnswer } = await setup(true, revoked);
    fireEvent.click(screen.getByRole("button", { name: "Approve as companionUser" }));
    resolveAnswer();
    await waitFor(() => expect(screen.getByTestId("turn-answer-text")).toHaveTextContent("no longer in the required privileged group"));
    expect(screen.getByTestId("verdict-banner")).toHaveTextContent("REFUSED");
    await waitFor(() => expect(screen.queryByTestId("owner-approval")).toBeNull());
    expect(screen.getByTestId("owner-record")).toHaveTextContent("Confirmed bycompanionUser");
    expect(screen.getByTestId("owner-record")).toHaveTextContent("DENY · group_entitlement");
    expect(screen.getByTestId("turn-governance")).toHaveTextContent("DENY");
    expect(screen.getByTestId("row-4")).toHaveTextContent("Refused");
    expect(screen.getByTestId("row-4")).toBeVisible();
    expect(screen.getByTestId("evidence-count")).toHaveTextContent("4 of 4 hops");
    expect(screen.getByTestId("now-line")).toHaveTextContent("Stopped");
    expect(screen.getByTestId("agent-status")).toHaveTextContent("Refused");
    await waitFor(() => expect(screen.getByTestId("sdp-narrative")).toHaveTextContent("approval revalidation refused the relayed change"));
    expect(screen.getByTestId("now-announce").textContent).not.toContain("Waiting HOLD");
    expect(screen.getAllByText(/Ask companionUser/).length).toBeGreaterThan(0);
  });
});
