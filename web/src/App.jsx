import { useCallback, useEffect, useState } from "react";
import PolicyGate from "./components/PolicyGate";
import DiagramTab from "./components/DiagramTab";
import TalkTrack from "./components/TalkTrack";
import HelpDialog from "./help-dialog/HelpDialog";
import ModeModal from "./mode-modal/ModeModal";
import AgentRunTab from "./AgentRunTab.jsx";
import { helpSections } from "./helpContent";
import ShelfLink from "./components/ShelfLink";
import VerifyMark from "./components/VerifyMark.jsx";
import CompactTopMenu from "./components/CompactTopMenu";
import ReturnLink from "./return-link/ReturnLink.jsx";
import { readReturnContext } from "./return-link/returnTargets.js";
import { scenarioFor, verticalFor } from "./handoffMap";
import { getJson, resetWorkspace, setMode } from "./api";
import { applyFontSize } from "./top-menu/TopMenu";

export const TABS = [
  { id: "agent", label: "Agent chat" },
  { id: "gate", label: "Delegation & entitlement" },
  { id: "diagram", label: "Diagram" },
  { id: "talk", label: "Talk track" },
];
// The agent chat is the default view (criterion 21); the mechanics tabs stay after it.
const DEFAULT_TAB = "agent";
// The Real-or-mock modal's lines (it replaced the simulation banner). It never claims a mode before it knows: until /api/info answers (or if it fails) it is
// not shown (mode null). Hosted is Mock only and has its own Mock line. Real is reserved in this build.
const TAIL = "Nothing here calls a real gateway, identity provider or tenant.";
export const MODE_LINES = {
  mock: `Simulated: a mock delegated token chain, a mock gateway policy and a mock entitlement directory. ${TAIL}`,
  hosted: `Hosted simulation: a mock delegated token chain, a mock gateway policy and a mock entitlement directory. ${TAIL}`,
  real: "Real is configured, but this build has no live-gateway data path yet: every run is still the mock delegated token chain, mock gateway policy and mock entitlement directory.",
};

const stored = (key, fallback, allowed = null) => {
  try {
    const value = localStorage.getItem(key) ?? fallback;
    return allowed && !allowed.includes(value) ? fallback : value;
  } catch { return fallback; }
};
const remember = (key, value) => { try { localStorage.setItem(key, value); } catch { /* View still works without storage */ } };
const typing = (target) => !!target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable);

const hashParts = () => {
  const h = window.location.hash.replace("#", "");
  const m = /^scenario-([a-z0-9-]{1,40})$/.exec(h);
  if (m) return { tab: "gate", scenario: m[1] };
  return { tab: TABS.some((t) => t.id === h) ? h : DEFAULT_TAB, scenario: null };
};

export default function App() {
  // Opened from Customer Agent LAB: preselect the matching scenario and vertical (handoffMap.js), once, on load.
  const [handoff] = useState(() => readReturnContext(window.location.search));
  const [vertical, setVertical] = useState(() => verticalFor(handoff) || "airlines");
  const [story, setStory] = useState(null);
  const [info, setInfo] = useState(undefined); // undefined = loading, null = failed
  const [shelfUrl, setShelfUrl] = useState(null);
  const [theme, setTheme] = useState(() => stored("dl.theme", "auto", ["auto", "light", "dark"]));
  const [fontSize, setFontSize] = useState(() => stored("dl.font", "M", ["S", "M", "L"]));
  const [error, setError] = useState(null);
  // The agent chat is the default view (criterion 21) — EXCEPT when another lab hands off a scenario
  // (Customer Agent LAB → #gate with the scenario preselected): the hand-off lands on the mechanics.
  const [requested, setRequested] = useState(() => hashParts().scenario || scenarioFor(handoff));
  // A hand-off (from=customer-agent) or a #gate hash lands on the mechanics; a plain visit opens the agent chat.
  const [tab, setTab] = useState(() => (requested || handoff?.from || hashParts().tab !== "agent" ? "gate" : "agent"));
  const [lastRun, setLastRun] = useState(null); // the gate tab's last run; the diagram tab shows its hops in the expanded boxes
  const [presenter, setPresenter] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [resetMsg, setResetMsg] = useState("");

  useEffect(() => { getJson("/api/info").then(setInfo, () => setInfo(null)); }, []);
  useEffect(() => { getJson("/api/shelf").then((j) => setShelfUrl(j?.shelfUrl || null), () => setShelfUrl(null)); }, []);
  useEffect(() => { getJson(`/api/scenarios?vertical=${encodeURIComponent(vertical)}`).then((j) => { setStory(j); setError(null); }, (e) => setError(e.message)); }, [vertical]);
  useEffect(() => {
    if (theme === "auto") { delete document.documentElement.dataset.theme; try { localStorage.removeItem("dl.theme"); } catch { /* not remembered */ } }
    else { document.documentElement.dataset.theme = theme; remember("dl.theme", theme); }
  }, [theme]);
  useEffect(() => { applyFontSize(fontSize); remember("dl.font", fontSize); }, [fontSize]);
  useEffect(() => {
    const on = () => { const p = hashParts(); setTab(p.tab); setRequested(p.scenario); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const select = (id) => { setTab(id); setRequested(null); try { window.history.replaceState(null, "", `#${id}`); } catch { /* ignore */ } };
  const pickScenario = (sid) => { try { window.history.replaceState(null, "", `#scenario-${sid}`); } catch { /* ignore */ } };

  useEffect(() => {
    const on = (e) => {
      if (document.querySelector('[role="dialog"][aria-modal="true"], .rn-backdrop, .fd-backdrop') || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      if (e.key === "p" || e.key === "P") setPresenter((v) => !v);
      else if (e.key === "Escape") setPresenter(false);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  const reset = useCallback(async () => {
    const ok = await resetWorkspace().catch(() => false);
    setResetSignal((n) => n + 1);
    setResetMsg(ok ? "Reset: your workspace's directory flips and runs are back to defaults." : "Reset failed on the server; the view was reset.");
  }, []);

  const switchMode = useCallback(async (next) => {
    if (!info || next === info.mode) return;
    const res = await setMode(next).catch(() => ({ ok: false }));
    if (res.ok) { window.location.reload(); }
    else setResetMsg(res.body?.detail || "Could not switch mode.");
  }, [info]);

  const hosted = story ? !!story.hosted : info ? !!info.hosted : null;
  const modeLines = { mock: hosted === true ? MODE_LINES.hosted : MODE_LINES.mock, real: MODE_LINES.real };
  const compactMode = (next) => { if (next === "real" && info?.realAvailable === false) { setResetMsg(info?.realReason || "Real is not configured. Mock keeps working."); return; } switchMode(next); };
  const navigation = <nav className="shell-bar__nav sheet__nav" aria-label="Lab sections">{TABS.map((t) => <a key={t.id} href={`#${t.id}`} aria-current={tab === t.id ? "page" : undefined} onClick={(event) => {
    // Preserve Cmd/Ctrl/Shift/Alt-click, middle-click and other native anchor behavior.
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    select(t.id);
  }}>{t.label}</a>)}</nav>;
  return (
    <div className={`app${presenter ? " app--presenter" : ""}`}>
      <header className="shell-bar">
        <span className="shell-brand">
          <span className="shell-logo" aria-hidden="true">DL</span>
          <span className="shell-brand__text"><h1>Delegation Lab</h1></span>
          <span hidden data-testid="mode-badge">{info && info.mode === "real" ? "Real" : "Mock"}</span>
        </span>
        <CompactTopMenu
          postman={{ repo: "curtismu7/delegation-lab-LAB", slug: "delegation-lab" }}
          mode={{ value: info?.mode === "real" ? "real" : info?.mode === "mock" ? "mock" : "unknown", onChange: switchMode, realAvailable: info ? info.realAvailable : false, realHintAlways: !info, realHint: info ? "Real is owner-run and RESERVED in this build: the toggle reports it, the live-gateway data path is not wired yet." : "Loading the lab's configured mode." }}
          modeUnknown={info === undefined}
          modeUnavailable={info === null}
          vertical={{ value: vertical, onChange: setVertical, options: story ? story.verticals : ["airlines"] }}
          theme={{ value: theme, onChange: setTheme }}
          fontSize={{ value: fontSize, onChange: setFontSize }}
          shelfUrl={shelfUrl || undefined}
          present={{ active: presenter, onToggle: () => setPresenter((v) => !v) }}
          talkTrack={{ active: tab === "talk", onToggle: () => select("talk") }}
          help={{ onClick: () => setHelpOpen(true), title: "What this lab is, and what is simulated" }}
          version={info?.version || null}
          onReset={reset}
          extra={<span className="shell-extras"><VerifyMark id="delegation-lab" /><ReturnLink app="delegation-lab" variant="header" /></span>}
        >
          {navigation}
          <span className="seg app-mode-sheet" role="group" aria-label="Mode" inert={!info ? "" : undefined} aria-busy={info === undefined} aria-disabled={info === null}>
            <button type="button" aria-pressed={info?.mode === "mock"} title={!info ? "The lab's configured mode is unavailable." : undefined} onClick={() => compactMode("mock")}>Mock</button>
            <button type="button" aria-pressed={info?.mode === "real"} aria-disabled={info?.realAvailable === false} title={!info ? "The lab's configured mode is unavailable." : info?.realAvailable === false ? "Real is reserved in this build; no live-gateway data path is wired." : undefined} onClick={() => compactMode("real")}>Real</button>
          </span>
          <label className="top-menu__ctl app-vertical-sheet">Vertical <select aria-label="Vertical" value={vertical} onChange={(e) => setVertical(e.target.value)}>{(story ? story.verticals : ["airlines"]).map((v) => <option key={v} value={v}>{v}</option>)}</select></label>
          <button type="button" className="tbtn app-postman" onClick={() => document.querySelector('[data-testid="postman-download"]')?.click()}>Postman</button>
          <ReturnLink app="delegation-lab" variant="header" className="tbtn app-return-sheet" />
        </CompactTopMenu>
      </header>
      <main className="page">
        <ReturnLink app="delegation-lab" />
        {error && <p className="app-error" role="alert">Could not load the lab ({error}). Is the server running?</p>}
        <p className="sr-only" role="status" aria-live="polite">{resetMsg}</p>
        {!presenter && story && <div className="page-head"><p className="intro">{story.intro}</p></div>}
        <div id={`panel-${tab}`}>
          {error ? null : !story ? <p className="muted">Loading...</p> : (
            <>
              {presenter && tab !== "talk" && (
                <aside className="presenter-say" data-testid="presenter-say" aria-label="Talk track">
                  {story.talkTrack.filter((t) => (tab === "gate" ? ["say-first", "consent", "gateway", "group", "tier", "unverified"] : ["say-first"]).includes(t.id)).map((t) => <p key={t.id}><strong>{t.title}.</strong> {t.say}</p>)}
                </aside>
              )}
              {tab === "agent" && <AgentRunTab key={vertical} vertical={vertical} resetSignal={resetSignal} onRun={setLastRun} cast={story.cast} />}
              {tab === "gate" && <PolicyGate key={vertical} vertical={vertical} story={story} resetSignal={resetSignal} requestedId={requested} onSelect={pickScenario} onRun={setLastRun} />}
              {tab === "diagram" && <DiagramTab vertical={vertical} resetSignal={resetSignal} run={lastRun} />}
              {tab === "talk" && <TalkTrack talk={story.talkTrack} />}
            </>
          )}
        </div>
      </main>
      <ModeModal mode={info ? (info.mode === "real" ? "real" : "mock") : null} lines={modeLines} storageKey="dl-mode" />
      <HelpDialog isOpen={helpOpen} onClose={() => setHelpOpen(false)} sections={helpSections(story?.cast?.castBrand)} docsUrl="https://github.com/curtismu7/delegation-lab-LAB#readme" />
    </div>
  );
}
