// The Agent chat tab (rule 31 + the chat-driver sweep): the presenter drives this lab's delegation
// flow in words. The agent column is the shared agent-run component; the evidence column draws the
// run's demo-hop/1 hops (consent → gateway → policy → tool) through the shared evidence views.
// Mock mode's reply comes from the lab's own interpreter (no model); Real mode's agent may only
// choose the use case — the verdict is always the engine's.
//
// The agent column FLOATS on request: a draggable, resizable, pop-out-able panel (the shared
// FloatingDialog, already vendored). Docked is the default two-column layout; Float turns the
// column into a panel over the evidence, position and size remembered per visitor (storageKey).
import { useEffect, useState } from "react";
import AgentColumn from "./agent-run/AgentColumn.jsx";
import EvidenceColumn from "./agent-run/EvidenceColumn.jsx";
import AgentRunLayout from "./agent-run/AgentRunLayout.jsx";
import useRevealedHops from "./agent-run/useRevealedHops.js";
import { nowOf } from "./agent-run/nowLine.js";
import { governanceOf } from "./agent-run/governance.js";
import { Json } from "./components/JsonPane.jsx";
import { chat } from "./api.js";
import FloatingDialog from "./floating-dialog/FloatingDialog";
import { AIRLINE } from "../../server/src/brand/airlineBrand.js";

// The reply is DERIVED from the run. Never write an answer the engine did not produce.
const replyOf = (run) => {
  if (run.decision === "PERMIT") {
    return { who: "Policy", outcome: "PERMIT", text: `Done — ${run.reason}. The tool ran fully attributable; the receipt is on the page.` };
  }
  return { who: run.stage === "gateway" ? "Gateway" : "Policy", outcome: "DENY", text: `I could not complete that. ${run.reason}${run.stage === "gateway" ? " Nothing reached the policy." : ""}` };
};

const STARTERS = [
  { id: "uc1", text: "Show my itinerary" },
  { id: "sensitive", text: "Look up my member profile" },
  { id: "uc21", text: "Refund $60000", stops: true },
  { id: "uc9a", text: "Flip demoUser to premium, then refund $60000", stops: true },
  { id: "actor", text: "Send it as a rogue agent", stops: true },
];

export default function AgentRunTab({ vertical = AIRLINE.vertical, resetSignal = 0, onRun, cast }) {
  const persona = { name: cast?.castAgentId || "passenger-chat-agent", user: "the passenger", company: cast?.castBrand || AIRLINE.name };
  const [run, setRun] = useState({ hops: [], hopsDemo: [], key: 0 });
  const [turns, setTurns] = useState([]);
  const [selected, setSelected] = useState(null);
  const [chatError, setChatError] = useState("");
  const [floating, setFloating] = useState(false);
  const live = useRevealedHops({ hops: run.hopsDemo, runKey: run.key });
  useEffect(() => { if (live.last) setSelected(live.last.n); }, [live.revealed, run.key]);

  const say = async (text) => {
    const id = Date.now();
    setChatError("");
    setTurns((t) => [...t, { id, you: text, working: true }]);
    setSelected(null);
    try {
      const res = await chat({ message: text });
      if (res.status !== 200 || !res.ok) {
        setChatError(res.body?.message || `The chat failed (HTTP ${res.status}).`);
        setTurns((t) => t.map((x) => (x.id === id ? { id, you: text, who: "Agent", text: res.body?.message || "The chat failed." } : x)));
        return;
      }
      const r0 = res.body?.run ?? {};
      setRun((r) => ({ hops: r0.hops ?? [], hopsDemo: r0.hopsDemo ?? [], key: r.key + 1, decision: r0.decision, stage: r0.stage, reason: r0.reason }));
      setTurns((t) => t.map((x) => (x.id === id ? { id, you: text, ...replyOf(r0), governance: governanceOf(r0.hopsDemo ?? []) } : x)));
      onRun?.(r0);
    } catch {
      setChatError("The chat could not reach this lab's server.");
      setTurns((t) => t.map((x) => (x.id === id ? { id, you: text, who: "Agent", text: "The chat could not reach the server." } : x)));
    }
  };

  const last = turns[turns.length - 1];
  const reply = live.done && run.hopsDemo.length ? { who: run.stage === "gateway" ? "Gateway" : "Policy", outcome: run.decision === "PERMIT" ? "PERMIT" : "DENY", text: `${run.decision === "PERMIT" ? "Done" : "I could not complete that"} — ${run.reason}` } : null;

  const agentColumn = <AgentColumn
    agent={{ initials: "AI", name: persona.name, actingFor: `${persona.user} · ${persona.company}` }}
    now={nowOf(live)}
    status={live.playing || last?.working ? "running" : live.held ? "held" : reply ? (reply.outcome === "DENY" ? "refused" : "done") : "ready"}
    starter={{ title: `${persona.name} at ${persona.company}`, blurb: "Ask in the passenger's words. Consent mints the delegated token; the gateway and policy decide; the evidence column draws every hop. Nothing calls Ping — every token is mock and labelled." }}
    turns={turns}
    scrollKey={last?.id}
    chips={{ label: "What to type", items: STARTERS.map((p) => ({ id: p.id, text: p.text, stops: p.stops, onPick: () => say(p.text) })) }}
    composer={{
      kind: "chat", onSubmit: say, running: live.playing || !!last?.working, maxLength: 2000,
      placeholder: "Type what the passenger would say",
      suggestions: { label: "Other ways to ask", items: [
        { id: "s1", text: "What trips do I have booked?" },
        { id: "s2", text: `Pull up my ${AIRLINE.loyaltyProgram} profile` },
        { id: "s3", text: "Refund my cancelled flight, $60000" },
        { id: "s4", text: "Promote demoUser to the premium tier and try the refund again" },
      ] },
    }}
  />;

  // Floating: the same column inside a non-modal FloatingDialog — drag by the title bar, resize from
  // any edge, pop out to its own window; position and size remembered (storageKey).
  const agentSlot = floating
    ? <FloatingDialog
        isOpen onClose={() => setFloating(false)}
        title={`Agent chat — ${persona.name}`} ariaLabel="Agent chat"
        placement="right" defaultWidth={430} defaultHeight={640} minWidth={320} minHeight={360}
        noBackdrop footer={null} storageKey="dl.agent-chat.float" className="agentfloat-panel">
        {agentColumn}
      </FloatingDialog>
    : agentColumn;

  return (
    <AgentRunLayout
      agent={agentSlot}
      evidence={<EvidenceColumn
        hops={run.hopsDemo} shown={live.shown} started={live.revealed > 0} selected={selected} onSelect={setSelected} onCloseDetail={() => setSelected(null)}
        working={live.playing} JsonView={Json} graph={null}
        decision={reply && { outcome: reply.outcome, text: reply.text }}>
        {chatError && <p className="app-error" role="alert" data-testid="chat-error">{chatError}</p>}
        <p className="agentfloat-row">
          <button type="button" className="agentfloat-toggle" data-testid="agent-float-toggle" aria-pressed={floating}
            onClick={() => setFloating((f) => !f)}>
            {floating ? "Dock the agent" : "Float the agent"}
          </button>
          <span className="muted agentfloat-hint" data-testid="agent-float-hint">
            {floating ? "Drag the title bar, resize from any edge, or pop the chat out to its own window." : "Float the chat to keep it beside the evidence while you read."}
          </span>
        </p>
      </EvidenceColumn>} />
  );
}
