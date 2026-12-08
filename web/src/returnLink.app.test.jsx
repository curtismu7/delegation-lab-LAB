// Opened from Customer Agent LAB: the strip and the header button show, the mapped scenario and vertical are preselected.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { scenarioFor, verticalFor, UC_SCENARIO } from "./handoffMap";
import { returnLinkFor } from "./return-link/returnTargets.js";
import { SCENARIOS } from "../../server/src/policyData.js";
import { VERTICALS } from "../../server/src/cast.js";

const calls = [];
vi.mock("./api", () => ({
  getJson: vi.fn(async (url) => { calls.push(url); return url.startsWith("/api/info") ? { mode: "mock", realAvailable: false, hosted: false } : { banner: "SIMULATED", intro: "i", verticals: ["airlines", "retail", "health", "finance"], scenarios: [], talkTrack: [] }; }),
  resetWorkspace: vi.fn(), setMode: vi.fn(),
}));
vi.mock("./components/PolicyGate", () => ({ default: ({ requestedId }) => <p data-testid="pg">{String(requestedId)}</p> }));
vi.mock("./components/DiagramTab", () => ({ default: () => null }));
vi.mock("./components/ShelfLink", () => ({ default: () => null }));
import App from "./App";

const NOTE = { name: "Opened from Customer Agent LAB" };
const openHandoff = () => { window.history.replaceState(null, "", "/?from=customer-agent&uc=UC9A&vertical=banking"); };
afterEach(() => { cleanup(); calls.length = 0; window.history.replaceState(null, "", "/"); });

describe("hand-off from Customer Agent LAB", () => {
  it("the vendored files match return-link.sha256, which names the parent commit", () => {
    const dir = path.join(process.cwd(), "src", "return-link");
    const text = fs.readFileSync(path.join(dir, "return-link.sha256"), "utf8");
    expect(text.split("\n")[0]).toMatch(/^# vendored byte for byte from curtismu7\/AI-DEMO-Standalone shared\/return-link at [0-9a-f]{7,40}/);
    const pins = text.split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split(/\s+/));
    expect(pins.map(([, f]) => f).sort()).toEqual(["ReturnLink.jsx", "ReturnLink.test.jsx", "returnTargets.js"]);
    for (const [h, f] of pins) expect(createHash("sha256").update(fs.readFileSync(path.join(dir, f))).digest("hex"), f).toBe(h);
  });

  it("every mapped use case names a real scenario, every mapped vertical a real vertical", () => {
    const ids = SCENARIOS.map((s) => s.id);
    for (const [uc, s] of Object.entries(UC_SCENARIO)) {
      expect(ids).toContain(s);
      expect(SCENARIOS.find((x) => x.id === s).title.startsWith(`${uc}:`)).toBe(true);
    }
    for (const v of ["banking", "healthcare", "retail", "airlines"]) expect(Object.keys(VERTICALS)).toContain(verticalFor({ vertical: v }));
    expect(scenarioFor({ uc: "UC47" })).toBeNull();
    expect(scenarioFor({ uc: "toString" })).toBeNull();
    expect(verticalFor({ vertical: "constructor" })).toBeNull();
  });

  it("UC9A in banking: the strip is first in the page, header Back; live-flip and finance are preselected", async () => {
    openHandoff();
    render(<App />);
    const note = screen.getByRole("note", NOTE);
    expect(note.textContent).toContain("UC9A");
    expect(screen.queryByTestId("banner")).toBeNull();
    expect(document.querySelector('header.shell-bar .shell-right a[data-testid="return-link"]')).not.toBeNull(); // canonical header Back
    expect(document.querySelector("main").firstElementChild).toBe(note); // shell bar first, then main with the hand-off strip first (the banner is gone)
    expect(screen.getByTestId("return-link")).toBeInTheDocument(); // canonical header
    fireEvent.click(screen.getByTestId("menu-button"));
    expect(screen.getByTestId("sheet-return-link")).toBeInTheDocument(); // the same canonical link in the phone sheet
    expect(screen.getByRole("button", { name: /Back to Customer Agent LAB/ })).toBeInTheDocument(); // page strip
    await waitFor(() => expect(screen.getByTestId("pg").textContent).toBe("live-flip"));
    expect(calls).toContain("/api/scenarios?vertical=finance");
  });

  it("an unmapped use case: strip only, defaults kept", async () => {
    window.history.replaceState(null, "", "/?from=customer-agent&uc=UC47&vertical=airlines");
    render(<App />);
    expect(screen.getByRole("note", NOTE)).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("pg").textContent).toBe("null"));
    expect(calls.filter((u) => u.startsWith("/api/scenarios")).every((u) => u.endsWith("airlines"))).toBe(true);
  });

  it("no from, an unknown from or a bad id: no strip, no button, defaults", async () => {
    // None of these is a valid hand-off (unknown from, or a bad uc), so the lab opens on the agent
    // chat (criterion 21) with the default scenario (none preselected) and no strip.
    for (const q of ["/", "/?from=elsewhere&uc=UC9", "/?from=customer-agent&uc=%3Cb%3E", "/?from=customer-agent&uc=UC9&vertical=a%20b"]) {
      window.history.replaceState(null, "", q);
      render(<App />);
      expect(screen.queryByRole("button", { name: /Back to/ })).toBeNull();
      expect(screen.queryByRole("note")).toBeNull();
      expect(screen.queryByTestId("pg")).toBeNull();
      await waitFor(() => expect(screen.getByTestId("agent-run")).toBeTruthy());
      cleanup();
    }
  });

  it("Back goes to the proxy path behind the lab proxy, to the direct URL on the app's own port", () => {
    window.history.replaceState(null, "", "/delegation-lab/?from=customer-agent&uc=UC1");
    expect(returnLinkFor("delegation-lab").href).toBe("/customer-agent/?returned=delegation-lab&uc=UC1");
    window.history.replaceState(null, "", "/?from=customer-agent&uc=UC1");
    expect(returnLinkFor("delegation-lab").href).toBe("http://127.0.0.1:5603/?returned=delegation-lab&uc=UC1");
  });
});
