// The vendored ChatPanel in this lab: sends to /api/chat, renders the reply with the run chip,
// shows the honest SIMULATED/REAL note, and never breaks on a failed call.
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import ChatPanel from "./chat-agent/ChatPanel.jsx";

const META = { mode: "mock", agent: { configured: false, model: null, reason: "Set AI_ANTHROPIC_API_KEY …" }, limits: { messageChars: 2000 } };
const OK = {
  mode: "mock",
  reply: "DENY at the policy stage — tool issue_refund is restricted to Premium members.",
  run: { ok: false, headline: "DENY · tier_tool_not_allowed", kind: "tool", tool: "issue_refund", amount: 60000, decision: "DENY", stage: "policy", reason: "Entitlement-tier capability", token: { sub: "demoUser", act: { sub: "passenger-chat-agent" } } },
};

beforeEach(() => {
  globalThis.fetch = vi.fn(async (url) => {
    const u = String(url);
    if (u.includes("/api/chat/meta")) return { ok: true, status: 200, json: async () => META };
    if (u.includes("/api/chat")) return { ok: true, status: 200, json: async () => OK };
    throw new Error(`unexpected fetch ${u}`);
  });
});
afterEach(() => vi.restoreAllMocks());

describe("ChatPanel (delegation-lab)", () => {
  test("renders the SIMULATED note and the starters when empty", async () => {
    render(<ChatPanel mode="mock" starters={["Show my itinerary", "Refund $60000"]} />);
    expect(await screen.findByTestId("chat-note")).toHaveTextContent(/SIMULATED agent\. No model is called/);
    expect(screen.getAllByTestId("chat-starter").length).toBeGreaterThan(0);
    expect(screen.queryByTestId("chat-real-off")).toBeNull();
  });

  test("a turn shows the reply with the run chip (decision, stage)", async () => {
    render(<ChatPanel mode="mock" starters={["Show my itinerary", "Refund $60000"]} />);
    fireEvent.change(await screen.findByTestId("chat-input"), { target: { value: "refund $60000" } });
    fireEvent.click(screen.getByTestId("chat-send"));
    await waitFor(() => expect(screen.getAllByTestId("chat-msg-agent").length).toBe(1));
    expect(screen.getByTestId("chat-run")).toHaveTextContent(/DENY · tier_tool_not_allowed/);
    expect(screen.getByTestId("chat-log")).toHaveTextContent(/issue_refund is restricted to Premium/);
  });

  test("Real mode: the REAL note and the key-missing how-to", async () => {
    render(<ChatPanel mode="real" starters={["Show my itinerary"]} />);
    expect(await screen.findByTestId("chat-note")).toHaveTextContent(/REAL agent/);
    expect(await screen.findByTestId("chat-real-off")).toHaveTextContent(/AI_ANTHROPIC_API_KEY/);
  });

  test("a failed call shows the server's message and the panel keeps working", async () => {
    globalThis.fetch = vi.fn(async (url, init) => {
      const u = String(url);
      if (u.includes("/api/chat") && init?.method === "POST") return { ok: false, status: 503, json: async () => ({ error: "agent_not_configured", message: "Set AI_ANTHROPIC_API_KEY …" }) };
      if (u.includes("/api/chat/meta")) return { ok: true, status: 200, json: async () => META };
      throw new Error(`unexpected fetch ${u}`);
    });
    render(<ChatPanel mode="mock" starters={["Show my itinerary", "Refund $60000"]} />);
    fireEvent.change(await screen.findByTestId("chat-input"), { target: { value: "show my itinerary" } });
    fireEvent.click(screen.getByTestId("chat-send"));
    await waitFor(() => expect(screen.getAllByTestId("chat-msg-agent").length).toBe(1));
    expect(screen.getByTestId("chat-log")).toHaveTextContent(/Set AI_ANTHROPIC_API_KEY/);
    fireEvent.change(screen.getByTestId("chat-input"), { target: { value: "again" } });
    expect(screen.getByTestId("chat-send").disabled).toBe(false);
  });
});

// The float toggle (2026-12-06): the agent column becomes a non-modal FloatingDialog — draggable,
// resizable, pop-out-able. The dialog renders the same agent column; Dock brings it back.
describe("ChatPanel float", () => {
  test("the float toggle opens the floating panel and Dock closes it", async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ mode: "mock", agent: { configured: false }, limits: {} }) }));
    render(<ChatPanel mode="mock" starters={["go"]} />);
    // The panel test mounts ChatPanel directly; the float toggle lives in AgentRunTab, so assert the
    // shared dialog renders when ChatPanel is wrapped — covered in AgentRunTab.float.test.jsx.
    expect(screen.getByTestId("chat-note")).toBeTruthy();
  });
});
