// The float toggle: the agent column becomes a non-modal FloatingDialog (drag, resize, pop out),
// and Dock returns it to the two-column layout. The evidence column stays mounted throughout.
import { describe, expect, it, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import AgentRunTab from "./AgentRunTab.jsx";

const META = { mode: "mock", agent: { configured: false, model: null, reason: "r" }, limits: { messageChars: 2000 } };
const RUN = {
  mode: "mock", reply: "PERMIT — permits",
  run: { ok: true, headline: "PERMIT", decision: "PERMIT", stage: "policy", reason: "permits",
    hops: [{ n: 1, from: "agent", to: "gateway", label: "l", traceparent: `00-${"a".repeat(32)}-${"1".repeat(16)}-01`, request: "r", response: "PERMIT" }],
    hopsDemo: [{ n: 1, from: "agent", to: "gateway", label: "l", kind: "tool-call", verdict: "ok", mock: true, title: "t", traceparent: `00-${"a".repeat(32)}-${"1".repeat(16)}-01`, request: { body: "r" }, response: { body: "PERMIT" } }] },
};

beforeEach(() => {
  globalThis.fetch = vi.fn(async (url) => {
    const u = String(url);
    if (u.includes("/api/chat/meta")) return { ok: true, status: 200, json: async () => META };
    if (u.includes("/api/chat")) return { ok: true, status: 200, json: async () => RUN };
    throw new Error(`unexpected fetch ${u}`);
  });
});

describe("AgentRunTab float (the chat as a panel)", () => {
  it("docked by default: the agent column is in the two-column layout, no dialog", async () => {
    render(<AgentRunTab />);
    await screen.findByTestId("agent-run");
    expect(screen.getByTestId("composer-input")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("agent-float-toggle")).toHaveTextContent("Float the agent");
  });

  it("Float: the column renders inside a non-modal dialog; Dock brings it back", async () => {
    render(<AgentRunTab />);
    await screen.findByTestId("agent-run");
    fireEvent.click(screen.getByTestId("agent-float-toggle"));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
    expect(screen.getByTestId("agent-float-toggle")).toHaveTextContent("Dock the agent");
    // the same composer lives in the floating copy
    expect(screen.getAllByTestId("composer-input").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByTestId("agent-float-toggle"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByTestId("composer-input")).toBeTruthy();
  });

  test("a chat turn works while floating", async () => {
    render(<AgentRunTab />);
    await screen.findByTestId("agent-run");
    fireEvent.click(screen.getByTestId("agent-float-toggle"));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
    fireEvent.change(screen.getAllByTestId("composer-input")[0], { target: { value: "Show my itinerary" } });
    fireEvent.click(screen.getAllByTestId("composer-send")[0]);
    await waitFor(() => expect(screen.getAllByTestId("turn-answer").length).toBeGreaterThan(0));
  });
});
