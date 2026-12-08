// The canonical placement controls and prompt picker belong to the kit, not a lab-made panel.
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import AgentRunTab from "./AgentRunTab.jsx";
import { loadChat } from "./agent-run/chatResume.js";

const RUN = {
  mode: "mock", reply: "PERMIT — permits",
  run: { decision: "PERMIT", stage: "policy", reason: "permits",
    hops: [{ n: 1, from: "agent", to: "gateway", label: "l", traceparent: `00-${"a".repeat(32)}-${"1".repeat(16)}-01`, request: "r", response: "PERMIT" }],
    hopsDemo: [{ n: 1, from: "agent", to: "gateway", label: "l", kind: "tool-call", verdict: "ok", mock: true, title: "t", traceparent: `00-${"a".repeat(32)}-${"1".repeat(16)}-01`, request: { body: "r" }, response: { body: "PERMIT" } }] },
};

beforeEach(() => {
  globalThis.fetch = vi.fn(async (url) => {
    const u = String(url);
    if (u.includes("/api/chat")) return { ok: true, status: 200, json: async () => RUN };
    if (u.endsWith("/api/hold")) return { ok: true, status: 200, json: async () => ({ hold: null }) };
    if (u.endsWith("/api/reset")) return { ok: true, status: 200, json: async () => ({ reset: "ok" }) };
    throw new Error(`unexpected fetch ${u}`);
  });
});

afterEach(() => window.sessionStorage.clear());

describe("AgentRunTab canonical controls", () => {
  it("opens docked with the prompt picker and placement controls", async () => {
    render(<AgentRunTab />);
    await screen.findByTestId("agent-run");
    expect(screen.getByTestId("composer-input")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("agent-float")).toHaveAttribute("aria-label", "Float the agent over the page");
    expect(screen.getByTestId("wtt-select")).toBeVisible();
    expect(screen.getByRole("option", { name: "Refund $60000" })).toBeVisible();
    fireEvent.change(screen.getByTestId("wtt-select"), { target: { value: "uc1" } });
    expect(screen.getByTestId("composer-input")).toHaveValue("Show my itinerary");
  });

  it("Float moves the agent and Put back restores the two-column layout", async () => {
    render(<AgentRunTab />);
    await screen.findByTestId("agent-run");
    fireEvent.click(screen.getByTestId("agent-float"));
    await waitFor(() => expect(screen.getByTestId("agent-column")).toHaveAttribute("data-place", "float"));
    expect(screen.getByTestId("agent-putback")).toBeVisible();
    expect(screen.getByTestId("composer-input")).toBeTruthy();
    fireEvent.click(screen.getByTestId("agent-putback"));
    await waitFor(() => expect(screen.getByTestId("agent-column")).toHaveAttribute("data-place", "dock"));
    expect(screen.getByTestId("composer-input")).toBeTruthy();
  });

  it("a filled prompt runs and Start over clears its conversation and server workspace", async () => {
    const onReset = vi.fn(async () => true);
    render(<AgentRunTab onReset={onReset} />);
    await screen.findByTestId("agent-run");
    fireEvent.change(screen.getByTestId("wtt-select"), { target: { value: "uc1" } });
    fireEvent.click(screen.getByTestId("composer-send"));
    await screen.findByTestId("turn-answer");
    expect(screen.getByTestId("owner-run-record")).toBeVisible();
    fireEvent.click(screen.getByTestId("owner-run-record"));
    expect(screen.getByTestId("owner-record")).toHaveTextContent("Requested by");
    await act(async () => window.dispatchEvent(new CustomEvent("lab:top-menu-reset")));
    await waitFor(() => expect(onReset).toHaveBeenCalledOnce());
    await waitFor(() => expect(screen.queryByTestId("turn-answer")).toBeNull());
    expect(screen.getByTestId("composer-input")).toHaveValue("");
    expect(screen.queryByTestId("owner-record")).toBeNull();
  });

  it("a failed server reset preserves the conversation and evidence", async () => {
    const onReset = vi.fn(async () => false);
    render(<AgentRunTab onReset={onReset} />);
    await screen.findByTestId("agent-run");
    fireEvent.change(screen.getByTestId("wtt-select"), { target: { value: "uc1" } });
    fireEvent.click(screen.getByTestId("composer-send"));
    await screen.findByTestId("turn-answer");
    await act(async () => window.dispatchEvent(new CustomEvent("lab:top-menu-reset")));
    await waitFor(() => expect(onReset).toHaveBeenCalledOnce());
    expect(screen.getByTestId("turn-answer")).toBeVisible();
    expect(screen.getByTestId("evidence-count")).toHaveTextContent("1 of 1 hops");
    expect(screen.getByTestId("composer-input")).toHaveValue("Show my itinerary");
    await waitFor(() => expect(loadChat("delegation-lab")[0]?.you).toBe("Show my itinerary"));
    expect(loadChat("delegation-lab")[0]?.text).toContain("Done —");
  });
});
