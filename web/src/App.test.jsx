import { describe, expect, it, beforeEach, vi } from "vitest";
import { render, screen, waitFor, within, act, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App, { MODE_LINES } from "./App";
import { labelOffsets } from "./components/PatternDiagram";
import { setJsonView } from "./components/JsonPane";
import { Hops } from "./components/PolicyGate";
import fs from "node:fs";
import path from "node:path";
import { AIRLINE, findRetiredNames } from "../../server/src/brand/airlineBrand.js";

const STORY = {
  title: "t", intro: `intro text for ${AIRLINE.name}`, banner: "SIMULATED: mock gate", tokenLabel: "MOCK policy decisions", hosted: false, verticals: ["airlines", "retail", "health"],
  rule: { name: "Delegation & entitlement policy (mock)", appliesTo: "Agent gateway", note: "n", defaults: { requiredGroup: "privileged", premiumGroup: "premiumTier", standardCeiling: 2000, premiumCeiling: 50000 } },
  tools: [
    { name: "get_itinerary", tier: "read", lesson: "l" },
    { name: "get_member_profile", tier: "read-sensitive", lesson: "l" },
    { name: "issue_refund", tier: "premium-write", lesson: "l" },
  ],
  scenarios: [
    { id: "consent-delegation", title: "UC1: consent mints act={agent}", user: "demoUser", groups: { demoUser: ["privileged"] }, tool: "get_itinerary", amount: null, expected: "PERMIT", lesson: "Attributable." },
    { id: "group-entitlement", title: "UC9: not in the required group", user: "demoUser", groups: { demoUser: [] }, tool: "get_member_profile", amount: null, expected: "DENY", lesson: "Denied regardless of scopes." },
  ],
  facts: [
    { id: "act-claim", status: "measured", text: "Consent mints act={agent}.", source: "agentMcpTokenService" },
    { id: "group-gate", status: "measured", text: "The group gate denies regardless of scopes.", source: "UC9" },
  ],
  talkTrack: [
    { id: "say-first", title: "Say first", say: `Everything is simulated for ${AIRLINE.name}.` },
    { id: "group", title: "The group gate", say: "The policy decides, not the token." },
  ],
  cast: { castHost: AIRLINE.host, castBrand: AIRLINE.name, castStarterBlurb: `Choose an itinerary, profile lookup or refund. ${AIRLINE.loyaltyProgram} decisions use the mock entitlement directory.` },
  verticalLabels: { airlines: AIRLINE.name, retail: "Retail", health: "Health" },
};
const DIAGRAM = {
  title: "Delegation & entitlement", intro: "diagram intro",
  nodes: [{ id: "agent", label: "AI agent", kind: "actor", x: 0, y: 0 }, { id: "gateway", label: "Gateway: chain + actor allow-list", kind: "policy", x: 300, y: 0 }],
  steps: [{ from: "agent", to: "gateway", label: "tools/call", say: "The agent calls the gateway." }, { from: "gateway", to: "agent", label: "Decision", say: "The gateway answers." }],
};
const hop = (n) => ({ n, from: "agent", to: "gateway", label: `hop ${n}`, traceparent: `00-${"a".repeat(32)}-${String(n).repeat(16)}-01`, request: `traceparent: 00-${"a".repeat(32)}-${String(n).repeat(16)}-01`, response: "HTTP/1.1 200 OK" });

const token = (sub = "demoUser", agent = "demo-agent") => ({ sub, act: { sub: agent }, aud: "gateway-api", scope: "mcp:tool_call", iat: 1, exp: 2, iss: "mock" });
const TOKEN = token();
let calls;
let override = {};
function mockFetch() {
  calls = [];
  let memberships = { demoUser: ["privileged"], premiumUser: ["privileged"] };
  globalThis.fetch = vi.fn(async (url, opts = {}) => {
    calls.push({ url, opts });
    const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
    if (url.startsWith("/api/scenarios")) return override.scenarios ? override.scenarios() : json(STORY);
    if (url === "/api/info") return override.info ? override.info() : json({ mode: "mock", simulated: true, hosted: false, version: "test-version" });
    if (url === "/api/shelf") return json({ shelfUrl: "https://shelf.example" });
    if (url.startsWith("/api/diagram")) return json(DIAGRAM);
    if (url === "/api/directory") return json({ groups: memberships, demoAgent: "demo-agent", workspace: "t" });
    if (url === "/api/directory/flip") {
      const b = JSON.parse(opts.body || "{}");
      memberships[b.user] = b.inGroup ? (b.premium ? ["privileged", "premiumTier"] : ["privileged"]) : [];
      return json({ user: b.user, groups: memberships[b.user], workspace: "t" });
    }
    if (url === "/api/consent") return json({ token: token(JSON.parse(opts.body || "{}").user || "demoUser", JSON.parse(opts.body || "{}").agent || "demo-agent"), workspace: "t" });
    if (url.startsWith("/api/tool")) {
      const b = JSON.parse(opts.body);
      const t = b.token || {};
      // gateway stage
      if (!t.sub) return json({ decision: "DENY", stage: "gateway", code: "missing_sub", reason: "sub missing", tool: b.tool, traceId: "a".repeat(32), hops: [hop(1), hop(2), hop(3)] }, 401);
      if (t.act?.sub && t.act.sub !== "demo-agent") return json({ decision: "DENY", stage: "gateway", code: "unauthorized_actor", reason: "not on the allow-list", tool: b.tool, traceId: "a".repeat(32), hops: [hop(1), hop(2), hop(3)] }, 401);
      // policy stage
      const groups = memberships[t.sub] || [];
      if (!groups.includes("privileged")) return json({ decision: "DENY", stage: "policy", code: "group_entitlement", reason: "not in the required group — regardless of scopes", tool: b.tool, user: t.sub, act: t.act, groups, tier: "Standard", traceId: "a".repeat(32), hops: [hop(1), hop(2), hop(3), hop(4), hop(5)] }, 403);
      if (b.tool === "issue_refund" && !groups.includes("premiumTier")) return json({ decision: "DENY", stage: "policy", code: "tier_tool_not_allowed", reason: "restricted to Premium members", tool: b.tool, user: t.sub, act: t.act, groups, tier: "Standard", traceId: "a".repeat(32), hops: [hop(1), hop(2), hop(3), hop(4), hop(5)] }, 403);
      if (b.tool === "issue_refund" && Number(b.amount) > 50000) return json({ decision: "DENY", stage: "policy", code: "tier_amount_exceeded", reason: "exceeds the Premium ceiling of $50000", tool: b.tool, user: t.sub, act: t.act, groups, tier: "Premium", traceId: "a".repeat(32), hops: [hop(1), hop(2), hop(3), hop(4), hop(5)] }, 403);
      return json({ decision: "PERMIT", stage: "policy", code: null, reason: "permits", tool: b.tool, user: t.sub, act: t.act, groups, tier: groups.includes("premiumTier") ? "Premium" : "Standard", traceId: "a".repeat(32), hops: [hop(1), hop(2), hop(3), hop(4), hop(5)] }, 200);
    }
    if (url === "/api/chat/meta") return json({ mode: "mock", agent: { configured: false, model: null, reason: "Set AI_ANTHROPIC_API_KEY …" }, limits: { messageChars: 2000 } });
    if (url === "/api/chat") {
      const b = JSON.parse(opts.body || "{}");
      // The same decision the /api/tool mock above makes, so the chat tests walk real shapes.
      const text = String(b.message || "");
      const tool = /profile|member|skymiles/i.test(text) ? "get_member_profile" : /refund/i.test(text) ? "issue_refund" : "get_itinerary";
      const amount = Number((text.match(/\$([0-9,]+)/) || [])[1]?.replace(/,/g, "")) || null;
      const user = /premiumUser/i.test(text) ? "premiumUser" : "demoUser";
      const rogue = /rogue/i.test(text);
      if (rogue) return json({ mode: "mock", reply: "DENY at the gateway stage", run: { decision: "DENY", stage: "gateway", code: "unauthorized_actor", reason: "not on the allow-list", tool, amount, hops: [hop(1), hop(2), hop(3)], hopsDemo: [hop(1), hop(2), hop(3)] } });
      const groups = memberships[user] || [];
      if (tool === "issue_refund" && !groups.includes("premiumTier")) return json({ mode: "mock", reply: "DENY at the policy stage", run: { decision: "DENY", stage: "policy", code: "tier_tool_not_allowed", reason: "restricted to Premium members", tool, amount, user, groups, tier: "Standard", hops: [hop(1), hop(2), hop(3), hop(4), hop(5)], hopsDemo: [hop(1), hop(2), hop(3), hop(4), hop(5)] } });
      if (tool === "issue_refund" && amount > 50000) return json({ mode: "mock", reply: "DENY at the policy stage", run: { decision: "DENY", stage: "policy", code: "tier_amount_exceeded", reason: "exceeds the Premium ceiling of $50000", tool, amount, user, groups, tier: "Premium", hops: [hop(1), hop(2), hop(3), hop(4), hop(5)], hopsDemo: [hop(1), hop(2), hop(3), hop(4), hop(5)] } });
      return json({ mode: "mock", reply: "PERMIT", run: { decision: "PERMIT", stage: "policy", code: null, reason: "permits", tool, amount, user, groups, tier: groups.includes("premiumTier") ? "Premium" : "Standard", hops: [hop(1), hop(2), hop(3), hop(4), hop(5)], hopsDemo: [hop(1), hop(2), hop(3), hop(4), hop(5)] } });
    }
    if (url === "/api/runs") return json({ workspace: "t", runs: [] });
    if (url === "/api/reset") { memberships = { demoUser: ["privileged"], premiumUser: ["privileged"] }; override = {}; return json({ reset: "ok" }); }
    return json({}, 404);
  });
}
beforeEach(() => { override = {}; mockFetch(); window.history.replaceState(null, "", "/"); });

const ready = async ({ run = false } = {}) => {
  render(<App />);
  await screen.findByTestId("agent-run");
  await screen.findByTestId("mode-modal-ok");
  if (run) {
    // One chat turn: the agent tab runs the flow on send, like the visitor would.
    fireEvent.change(screen.getByTestId("composer-input"), { target: { value: "Show my itinerary" } });
    fireEvent.click(screen.getByTestId("composer-send"));
    await waitFor(() => expect(screen.getByTestId("turn-answer")).toBeInTheDocument());
  }
};


// The lab now opens on the agent chat; a test that exercises another tab clicks its nav link first.
const goTo = async (label, testid) => {
  await userEvent.click(within(await screen.findByTestId("shell-bar")).getByRole("link", { name: label }));
  await screen.findByTestId(testid);
};

describe("shell", () => {
  it("renders the shared airline cast across the landing agent, Help and talk track", async () => {
    await ready();
    expect(document.body.textContent).toContain(AIRLINE.name);
    expect(document.body.textContent).toContain(AIRLINE.loyaltyProgram);
    await userEvent.click(screen.getByTestId("help-menu"));
    await userEvent.click(screen.getByTestId("help-link"));
    const help = await screen.findByTestId("help-dialog");
    expect(help).toHaveTextContent(AIRLINE.name);
    const closes = within(help).getAllByRole("button", { name: "Close" });
    fireEvent.click(closes[closes.length - 1]);
    await waitFor(() => expect(screen.queryByTestId("help-dialog")).toBeNull());
    await goTo("Talk track", "talk-track");
    expect(document.body.textContent).toContain(AIRLINE.name);
    expect(findRetiredNames(document.body.textContent)).toEqual([]);
  });
  it("opens on the MOCK modal (no banner), shows the mode, and sends X-Workspace on API calls", async () => {
    await ready({ run: true });
    expect(screen.getByTestId("mode-modal")).toHaveAttribute("data-mode", "mock");
    expect(screen.getByTestId("mode-modal")).toHaveTextContent("MOCK");
    expect(screen.getByTestId("mode-modal")).toHaveTextContent(MODE_LINES.mock);
    expect(screen.getByTestId("mode-modal")).toHaveTextContent(/^MOCKSimulated: a mock delegated token chain/);
    expect(screen.queryByTestId("banner")).toBeNull();
    expect(document.querySelector(".banner")).toBeNull();
    expect(screen.getByTestId("mode-mock")).toHaveAttribute("aria-pressed", "true");
    const ev = calls.find((c) => c.url.startsWith("/api/") && c.opts.method === "POST");
    expect(ev).toBeTruthy();
    expect(ev.opts.headers["x-workspace"] ?? ev.opts.headers?.get?.("x-workspace")).toMatch(/^[a-z0-9-]{1,40}$/);
  });
  it("Reset calls /api/reset", async () => {
    await ready({ run: true });
    await userEvent.click(screen.getByTestId("reset"));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/reset" && c.opts.method === "POST")).toBe(true));
  });
  it("final UI keeps every destination and tool reachable, including in the compact sheet", async () => {
    await ready();
    await userEvent.click(screen.getByTestId("mode-modal-ok"));
    expect(screen.getByTestId("mode-mock")).toHaveAttribute("aria-pressed", "true");
    const menu = screen.getByTestId("shell-bar");
    for (const name of ["Agent chat", "Delegation & entitlement", "Diagram", "Talk track"]) expect(within(menu).getByRole("link", { name })).toBeInTheDocument();
    await screen.findByTestId("shelf-link");
    for (const id of ["mode-seg", "presenter", "talk-track-toggle", "shelf-link", "help-menu", "view-menu", "reset"]) expect(screen.getByTestId(id)).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("help-menu"));
    for (const id of ["help-link", "version", "postman-download"]) expect(screen.getByTestId(id)).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByTestId("view-menu"));
    expect(screen.getByTestId("vertical-select")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("view-menu"));
    expect(screen.getByRole("link", { name: "Shelf", exact: true })).toHaveAttribute("href", "https://shelf.example");
    await userEvent.click(screen.getByTestId("menu-button"));
    const sheet = screen.getByTestId("menu-sheet");
    for (const name of ["Delegation & entitlement", "Diagram", "Present", "Shelf", "Help for this lab", "Reset"]) expect(within(sheet).getByText(name, { exact: true })).toBeInTheDocument();
    expect(within(sheet).getAllByText("Talk track", { exact: true })).toHaveLength(2); // destination and tool
    expect(within(sheet).getByTestId("sheet-vertical-select")).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Download Postman collection" })).toBeInTheDocument();
    // Criterion 28 at this pin: mode stays in the header; the phone sheet carries the remaining tools.
    expect(document.querySelector('[data-testid="help-dialog"] h2')).toBeNull();
    await userEvent.click(within(sheet).getByRole("link", { name: "Diagram", exact: true }));
    await waitFor(() => expect(screen.getByRole("group", { name: "Diagram", exact: true })).toBeInTheDocument());
    await waitFor(() => expect(screen.queryByTestId("menu-sheet")).toBeNull());
    expect(screen.getByTestId("menu-button")).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(screen.getByTestId("menu-button"));
    await userEvent.click(within(screen.getByTestId("menu-sheet")).getByRole("link", { name: "Diagram", exact: true }));
    await waitFor(() => expect(screen.queryByTestId("menu-sheet")).toBeNull());
    expect(screen.getByTestId("menu-button")).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(screen.getByTestId("view-menu"));
    const view = screen.getByTestId("view-pop");
    await userEvent.click(within(view).getByTestId("view-theme-dark"));
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    await userEvent.click(within(view).getByTestId("view-font-L"));
    expect(document.documentElement.style.getPropertyValue("--fs")).toBe("18px");
    const css = fs.readFileSync(path.join(process.cwd(), "src", "app.css"), "utf8");
    expect(css).toMatch(/html\s*\{\s*font-size:\s*var\(--fs,\s*16px\);/);
    // The header's responsive CSS is vendored, never overridden by the lab.
    const shellCss = fs.readFileSync(path.join(process.cwd(), "src", "top-menu", "top-menu.css"), "utf8");
    expect(shellCss).toContain(".shell-bar--std");
    expect(css).not.toMatch(/\.shell-bar\s*\{/);
    expect(document.querySelector('[data-testid="help-dialog"] h2')).toBeNull();
  });
  it("compact navigation dismisses with Escape and restores focus after Escape or destination selection", async () => {
    await ready();
    await userEvent.click(screen.getByTestId("mode-modal-ok"));
    await userEvent.click(screen.getByTestId("menu-button"));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("menu-sheet")).toBeNull());
    expect(screen.getByTestId("menu-button")).toHaveFocus();
    await userEvent.click(screen.getByTestId("menu-button"));
    await userEvent.click(within(screen.getByTestId("menu-sheet")).getByRole("link", { name: "Diagram", exact: true }));
    await waitFor(() => expect(screen.queryByTestId("menu-sheet")).toBeNull());
    expect(screen.getByTestId("menu-button")).toHaveFocus();
  });
  it.each([
    { tool: "Help for this lab", dialog: "help-dialog" },
    { tool: "What's new in test-version", dialog: "release-notes" },
  ])("keeps focus inside the compact $tool dialog after the next animation frame", async ({ tool, dialog }) => {
    await ready();
    await userEvent.click(screen.getByTestId("mode-modal-ok"));
    await userEvent.click(screen.getByTestId("menu-button"));
    await userEvent.click(within(screen.getByTestId("menu-sheet")).getByRole("button", { name: tool, exact: true }));
    const opened = screen.getByTestId(dialog);
    expect(opened.contains(document.activeElement)).toBe(true);
    await act(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    expect(opened.contains(document.activeElement)).toBe(true);
    expect(screen.getByTestId("menu-button")).not.toHaveFocus();
  });
  it("returns compact focus to Menu after Reset instead", async () => {
    await ready();
    await userEvent.click(screen.getByTestId("mode-modal-ok"));
    await userEvent.click(screen.getByTestId("menu-button"));
    await userEvent.click(within(screen.getByTestId("menu-sheet")).getByRole("button", { name: "Reset", exact: true }));
    await act(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    expect(screen.getByTestId("menu-button")).toHaveFocus();
  });
  it("keeps the toolbar inert and indeterminate while the mode is loading", async () => {
    override.info = () => new Promise(() => {});
    const { container } = render(<App />);
    expect(container.querySelector(".compact-top-menu")).toHaveAttribute("inert");
    expect(container.querySelector(".compact-top-menu")).toHaveAttribute("aria-busy", "true");
    expect(container.querySelector(".compact-top-menu")).toHaveTextContent("MockReal");
    await waitFor(() => expect(calls.some(c => c.url === "/api/scenarios?vertical=airlines")).toBe(true));
  });
  it("keeps navigation and tools usable after /api/info fails while mode stays indeterminate", async () => {
    override.info = () => Promise.reject(new Error("metadata unavailable"));
    const { container } = render(<App />);
    const toolbar = container.querySelector(".compact-top-menu");
    await screen.findByTestId("agent-run");
    await goTo("Delegation & entitlement", "verdict");
    expect(toolbar).not.toHaveAttribute("inert");
    expect(toolbar).toHaveAttribute("aria-busy", "false");
    await userEvent.click(screen.getByTestId("menu-button"));
    expect(toolbar.querySelectorAll('.seg[role="group"][aria-label="Mode"]')).toHaveLength(1);
    for (const group of toolbar.querySelectorAll('.seg[role="group"][aria-label="Mode"]')) {
      expect(group).toHaveAttribute("inert");
      expect(group).toHaveAttribute("aria-disabled", "true");
      expect(group).toHaveAttribute("aria-busy", "false");
    }
    expect(screen.getByTestId("mode-mock")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByTestId("mode-real")).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(screen.getByTestId("sheet-nav-diagram"));
    expect(await screen.findByRole("group", { name: "Diagram", exact: true })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "Talk track", exact: true }));
    expect(screen.getByTestId("talk-track")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("help-menu"));
    await userEvent.click(screen.getByTestId("help-link"));
    expect(screen.getByTestId("help-dialog")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByTestId("menu-button"));
    expect(screen.getByTestId("menu-sheet")).toBeInTheDocument();
    await userEvent.click(within(screen.getByTestId("menu-sheet")).getByRole("button", { name: "Reset", exact: true }));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/reset" && c.opts.method === "POST")).toBe(true));
  });
  it("keeps modified destination clicks native without changing the current page", async () => {
    await ready();
    await userEvent.click(screen.getByTestId("mode-modal-ok"));
    await goTo("Delegation & entitlement", "verdict"); // the assertion below expects the gate tab to remain current
    await userEvent.click(screen.getByTestId("menu-button"));
    const diagram = await within(await screen.findByTestId("menu-sheet")).findByRole("link", { name: "Diagram", exact: true });
    const plainClick = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ctrlKey: true });
    expect(diagram.dispatchEvent(plainClick)).toBe(true);
    expect(diagram).not.toHaveAttribute("aria-current");
    // A modified destination click opens a new tab; this tab's current section never changes.
    expect(screen.getByTestId("verdict")).toBeInTheDocument();
    expect(screen.getByTestId("menu-sheet")).toBeInTheDocument();
    expect(screen.getByTestId("nav-gate")).toHaveAttribute("aria-current", "page");
  });
  it("View selection persists and blocked storage retains the current selection", async () => {
    await ready();
    await userEvent.click(screen.getByTestId("mode-modal-ok"));
    await userEvent.click(screen.getByTestId("view-menu"));
    await userEvent.click(screen.getByTestId("view-theme-light"));
    await userEvent.click(screen.getByTestId("view-font-S"));
    expect(localStorage.getItem("dl.theme")).toBe("light");
    expect(localStorage.getItem("dl.font")).toBe("S");
    const own = Object.getOwnPropertyDescriptor(window, "localStorage");
    Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } } });
    try {
      await userEvent.click(screen.getByTestId("view-font-M"));
      await userEvent.click(screen.getByTestId("view-theme-dark"));
      expect(screen.getByTestId("view-font-M")).toHaveAttribute("aria-pressed", "true");
      expect(document.documentElement).toHaveAttribute("data-theme", "dark");
      expect(document.documentElement.style.getPropertyValue("--fs")).toBe("16px");
    } finally { if (own) Object.defineProperty(window, "localStorage", own); }
  });
});

describe("delegation & entitlement tab", () => {
  it("runs the UC1 scenario: PERMITTED with the token chain shown, hops and facts", async () => {
    await ready();
    await goTo("Delegation & entitlement", "verdict");
    await goTo("Delegation & entitlement", "verdict");
    await waitFor(() => expect(screen.getByTestId("verdict")).toHaveTextContent("PERMITTED"));
    expect(screen.getByTestId("who")).toHaveTextContent("act=demo-agent");
    expect(screen.getByTestId("hops")).toHaveTextContent(/traceparent: 00-a{32}-1{16}-01/);
    expect(screen.getByTestId("facts")).toHaveTextContent("measured");
  });
  it("sends the picked vertical on every /api/tool call, so the hops use that pack's gateway host and not the server default", async () => {
    await ready();
    await goTo("Delegation & entitlement", "verdict");
    await goTo("Delegation & entitlement", "verdict");
    await waitFor(() => expect(calls.some((c) => c.url === "/api/tool?vertical=airlines")).toBe(true));
    expect(calls.some((c) => c.url === "/api/tool")).toBe(false);
    await userEvent.click(screen.getByTestId("view-menu"));
    await userEvent.click(screen.getByTestId("view-vertical-retail"));
    await waitFor(() => expect(calls.some((c) => c.url.startsWith("/api/scenarios?vertical=retail"))).toBe(true));
    await userEvent.click(await screen.findByRole("button", { name: /UC9: not in the required group/ }));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/tool?vertical=retail")).toBe(true));
    const before = calls.length;
    await userEvent.click(screen.getByTestId("call-run"));
    await waitFor(() => expect(calls.slice(before).some((c) => c.url === "/api/tool?vertical=retail")).toBe(true));
    expect(calls.filter((c) => c.url.startsWith("/api/tool")).slice(-2).every((c) => c.url === "/api/tool?vertical=retail")).toBe(true);
  });
  it("routes UC9 to DENIED at the policy stage with the group reason", async () => {
    await ready();
    await goTo("Delegation & entitlement", "verdict");
    await userEvent.click(screen.getByRole("button", { name: /UC9: not in the required group/ }));
    await waitFor(() => expect(screen.getByTestId("verdict")).toHaveTextContent("DENIED"));
    expect(screen.getByTestId("stage")).toHaveTextContent("POLICY decided");
    expect(screen.getByTestId("verdict")).toHaveTextContent("regardless of scopes");
    expect(screen.getByTestId("lesson")).toHaveTextContent("Denied regardless of scopes.");
  });
  it("the live directory board flips membership and shows the groups", async () => {
    await ready();
    await goTo("Delegation & entitlement", "verdict");
    await userEvent.click(screen.getByTestId("flip-privileged"));
    await waitFor(() => expect(screen.getByTestId("dir-msg")).toHaveTextContent("demoUser -> [ no groups ]"));
    await waitFor(() => expect(screen.getByTestId("dir-groups")).toHaveTextContent("demoUser: [ no groups ]"));
  });
  it("a manual call with a rogue agent id is refused at the gateway stage", async () => {
    await ready();
    await goTo("Delegation & entitlement", "verdict");
    await userEvent.clear(screen.getByTestId("call-agent"));
    await userEvent.type(screen.getByTestId("call-agent"), "rogue");
    await userEvent.click(screen.getByTestId("call-run"));
    await waitFor(() => expect(screen.getByTestId("verdict")).toHaveTextContent("DENIED"));
    expect(screen.getByTestId("stage")).toHaveTextContent("GATEWAY refused");
    expect(screen.getByTestId("verdict")).toHaveTextContent("allow-list");
  });
});

describe("diagram tab", () => {
  it("draws the boxes from /api/diagram and Simulate highlights a step; Reset clears it", async () => {
    await ready();
    await userEvent.click(screen.getByRole("link", { name: "Diagram" }));
    expect(await screen.findByText("Gateway: chain + actor allow-list")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Diagram" })).toHaveAttribute("aria-current", "page"); // shell-bar pill nav marks the current page
    expect(screen.getByRole("link", { name: "Delegation & entitlement" })).not.toHaveAttribute("aria-current");
    expect(calls.some((c) => c.url.startsWith("/api/diagram?vertical=airlines"))).toBe(true);
    expect(screen.getByTestId("mode-modal")).toBeInTheDocument();
    expect(screen.getByLabelText(/Step time/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /simulate/i }));
    expect(await screen.findByTestId("pattern-now")).toHaveTextContent("Step 1: tools/call");
    await userEvent.click(screen.getByTestId("reset"));
    await waitFor(() => expect(screen.queryByTestId("pattern-now")).toBeNull());
  });
});

describe("talk track and presenter mode", () => {
  it("lists the talk track; presenter mode shows the say-text; Esc leaves", async () => {
    await ready();
    await userEvent.click(screen.getByRole("link", { name: "Talk track" }));
    expect(screen.getByTestId("talk-track")).toHaveTextContent(`Everything is simulated for ${AIRLINE.name}.`);
    await userEvent.click(screen.getByRole("link", { name: "Delegation & entitlement" }));
    await userEvent.click(screen.getByTestId("mode-modal-ok")); // the modal owns the keyboard while it is open
    await userEvent.keyboard("p");
    expect(await screen.findByTestId("presenter-say")).toHaveTextContent("The policy decides, not the token.");
    expect(document.querySelector(".app--presenter")).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(document.querySelector(".app--presenter")).toBeNull();
  });
  it("the hosted build says Hosted simulation in the MOCK modal", async () => {
    STORY.hosted = true;
    try { render(<App />); await waitFor(() => expect(screen.getByTestId("mode-modal")).toHaveTextContent(/^MOCKHosted simulation:/)); expect(screen.getByTestId("mode-modal")).toHaveAttribute("data-mode", "mock"); expect(screen.getByTestId("mode-mock")).toHaveAttribute("aria-pressed", "true"); }
    finally { STORY.hosted = false; }
  });
});

describe("diagram edge labels", () => {
  it("nudges the two labels of a back-and-forth pair in opposite directions and leaves the rest alone", () => {
    const steps = [{ from: "a", to: "b" }, { from: "b", to: "a" }, { from: "a", to: "c" }];
    expect(labelOffsets(steps)).toEqual([-16, 16, 0]);
    expect(labelOffsets([])).toEqual([]);
  });
});

describe("mode modal on every tab, presenter mode, hosted mode and the unknown state", () => {
  it("covers the page until Got it, stays across the tabs and presenter mode, never comes back this session, and there is no banner", async () => {
    await ready();
    for (const name of ["Diagram", "Talk track"]) {
      await userEvent.click(screen.getByRole("link", { name }));
      expect(screen.getByTestId("mode-modal")).toBeVisible();
      expect(screen.queryByTestId("banner")).toBeNull();
    }
    await userEvent.click(screen.getByTestId("mode-modal-ok"));
    expect(screen.queryByTestId("mode-modal")).toBeNull();
    await userEvent.click(screen.getByRole("link", { name: "Delegation & entitlement" }));
    await userEvent.keyboard("p");
    expect(await screen.findByTestId("presenter-say")).toBeInTheDocument();
    expect(screen.queryByTestId("mode-modal")).toBeNull();
  });
  it("hosted: shows the Hosted simulation line from /api/info even before /api/scenarios answers, never the plain Simulated one", async () => {
    override.info = async () => ({ ok: true, status: 200, json: async () => ({ mode: "mock", simulated: true, hosted: true }) });
    override.scenarios = () => new Promise(() => {});
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("mode-modal")).toHaveTextContent(MODE_LINES.hosted));
    expect(screen.getByTestId("mode-modal")).toHaveAttribute("data-mode", "mock");
    expect(screen.getByTestId("mode-modal")).not.toHaveTextContent(MODE_LINES.mock);
    expect(screen.getByTestId("mode-modal")).toBeVisible();
  });
  it("when /api/info fails (or has not answered) there is no modal: the mode is not known", async () => {
    override.info = async () => json404();
    override.scenarios = async () => json404();
    function json404() { return { ok: false, status: 404, json: async () => ({}) }; }
    render(<App />);
    await screen.findByRole("alert");
    expect(screen.queryByTestId("mode-modal")).toBeNull();
  });
  it("Real: no modal until /api/info answers (no MOCK flash), then REAL labels the configured chat and simulated delegation", async () => {
    let release; const held = new Promise((r) => { release = r; });
    override.info = async () => { await held; return { ok: true, status: 200, json: async () => ({ mode: "real", simulated: true, hosted: false, realAvailable: true }) }; };
    render(<App />);
    await screen.findByTestId("agent-run");
    await goTo("Delegation & entitlement", "verdict");
    expect(screen.queryByTestId("mode-modal")).toBeNull();
    release();
    await waitFor(() => expect(screen.getByTestId("mode-modal")).toHaveAttribute("data-mode", "real"));
    expect(screen.getByTestId("mode-modal")).toHaveTextContent("REAL");
    expect(screen.getByTestId("mode-modal")).toHaveTextContent(MODE_LINES.real);
    expect(MODE_LINES.real).toMatch(/configured Messages API/);
    expect(MODE_LINES.real).toMatch(/in-process mock/);
    expect(MODE_LINES.real).toMatch(/no real .* tenant/);
  });
});

describe("JSON panes (Rule 24)", () => {
  // The Form | JSON choice is shared module state: set it, then assert the view the test means.
  beforeEach(() => setJsonView("form"));
  it("the scenario input is a Form | JSON pane with this lab's keys stood out, and never scrolls", async () => {
    await ready();
    await goTo("Delegation & entitlement", "scenario-prefs-box");
    const box = screen.getByTestId("scenario-prefs-box");
    expect(box).toHaveAttribute("data-view", "form");
    expect(screen.getByTestId("scenario-prefs-formatted")).toHaveTextContent("Form");
    expect(screen.getByTestId("scenario-prefs-raw")).toHaveTextContent("JSON");
    expect(box.querySelector('[data-hot="true"]')).not.toBeNull();
    expect(screen.getByTestId("scenario-prefs")).toHaveTextContent("get_itinerary");
    await userEvent.click(screen.getByTestId("scenario-prefs-raw"));
    expect(box).toHaveAttribute("data-view", "raw");
    expect(screen.getByTestId("scenario-prefs")).toHaveTextContent('"tool": "get_itinerary"');
    expect(box.querySelector(".jtok--hot")).not.toBeNull();
    expect(screen.getByTestId("scenario-prefs").style.maxHeight).toBe("");
  });
  it("a hop's JSON-RPC body goes through the pane; the HTTP headers and non-JSON hops stay text", () => {
    const body = '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"issue_refund","arguments":{"amount":900}}}';
    const hops = [
      { n: 1, label: "call", request: `POST https://gateway.example/mcp/tool\ncontent-type: application/json\n\n${body}`, response: "traceparent: 00-a-b-01" },
      { n: 2, label: "validate", request: "validateToken(sub=demoUser)", response: "valid: ok" },
    ];
    render(<Hops hops={hops} traceId="t" />);
    const paneBody = screen.getByLabelText("Request of hop 1, body");
    expect(paneBody.closest(".jsonbox")).toHaveAttribute("data-view", "form");
    expect(within(paneBody).getByText("tools/call")).toBeInTheDocument();
    const headers = screen.getByLabelText("Request of hop 1, headers");
    expect(headers.closest(".jsonbox")).toHaveAttribute("data-view", "text");
    expect(headers).toHaveTextContent("POST https://gateway.example/mcp/tool");
    expect(headers).not.toHaveTextContent("jsonrpc");
    expect(screen.getByLabelText("Response of hop 1").closest(".jsonbox")).toHaveAttribute("data-view", "text");
    expect(screen.getAllByRole("button", { name: "JSON" })).toHaveLength(1);
  });
});
