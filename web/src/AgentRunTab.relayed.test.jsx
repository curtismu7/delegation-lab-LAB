// Scenario 8: the agent column holds a relayed change for its owner. The buttons answer the
// workspace's hold, not the model, and the held hops continue into the final dispatch/refusal.
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import AgentRunTab from "./AgentRunTab.jsx";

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
const finalRun = (approve) => ({
  ...HELD, decision: approve ? "PERMIT" : "DENY", code: approve ? "owner_confirmed" : "owner_declined",
  reason: approve ? "companionUser confirmed the relayed change." : "companionUser declined the relayed change.",
  confirmedBy: "companionUser", requestedBy: "demoUser",
  hopsDemo: [...HELD.hopsDemo.map((hop) => hop.kind === "ciba-authorize" ? { ...hop, verdict: "ok" } : hop),
    { n: 3, from: "agent", to: "authz", label: `Owner answered: companionUser ${approve ? "approved" : "declined"}`, title: "CIBA approved", kind: "ciba-poll", verdict: approve ? "ok" : "deny", mock: true, traceparent: `00-${"a".repeat(32)}-${"3".repeat(16)}-01`, request: { body: "answer" }, response: { body: approve ? "APPROVED" : "DECLINED" } },
    { n: 4, from: "authz", to: approve ? "mcp" : "agent", label: approve ? "PERMIT after owner confirmation: dispatch the relayed change" : "DENY: companionUser declined the relayed change", title: approve ? "Tool" : "Refused", kind: approve ? "tool-dispatched" : "tool-refused", verdict: approve ? "ok" : "deny", mock: true, traceparent: `00-${"a".repeat(32)}-${"4".repeat(16)}-01`, request: { body: "dispatch" }, response: { body: approve ? "PERMIT" : "DENY" } },
  ],
});

async function setup(approve) {
  const calls = [];
  let resolveAnswer;
  globalThis.fetch = vi.fn((url, opts = {}) => {
    calls.push({ url, opts });
    if (String(url).includes("/api/chat")) return Promise.resolve({ ok: true, status: 200, json: async () => ({ run: HELD }) });
    if (String(url).includes("/api/hold/hold-1")) return new Promise((resolve) => { resolveAnswer = () => resolve({ ok: true, status: 200, json: async () => ({ run: finalRun(approve), ...finalRun(approve) }) }); });
    return Promise.reject(new Error(`unexpected ${url}`));
  });
  render(<AgentRunTab />);
  await screen.findByTestId("agent-run");
  fireEvent.click(screen.getByRole("button", { name: "Change my companion's meal request to vegetarian" }));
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
    await waitFor(() => expect(screen.getByTestId("turn-answer-text")).toHaveTextContent("companionUser confirmed"));
    expect(screen.queryByTestId("owner-approval")).toBeNull();
    expect(screen.getByTestId("verdict-banner")).toHaveTextContent("ALLOWED");
    expect(screen.getByTestId("run-record")).toHaveTextContent("Requested bydemoUser");
    expect(screen.getByTestId("run-record")).toHaveTextContent("Confirmed bycompanionUser");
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
});
