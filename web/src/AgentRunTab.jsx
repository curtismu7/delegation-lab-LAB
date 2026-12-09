// The Agent chat tab (rule 31 + the chat-driver sweep): the presenter drives this lab's delegation
// flow in words. The agent column is the shared agent-run component; the evidence column draws the
// run's demo-hop/1 hops (consent → gateway → policy → tool) through the shared evidence views.
// Mock mode's reply comes from the lab's own interpreter (no model); Real mode's agent may only
// choose the use case — the verdict is always the engine's.
//
// The agent column FLOATS on request: a draggable, resizable, pop-out-able panel (the shared
// FloatingDialog, already vendored). Docked is the default two-column layout; Float turns the
// column into a panel over the evidence, position and size remembered per visitor (storageKey).
import { useEffect, useRef, useState } from "react";
import AgentColumn from "./agent-run/AgentColumn.jsx";
import EvidenceColumn from "./agent-run/EvidenceColumn.jsx";
import AgentRunLayout from "./agent-run/AgentRunLayout.jsx";
import useRevealedHops from "./agent-run/useRevealedHops.js";
import { nowOf } from "./agent-run/nowLine.js";
import { governanceOf } from "./agent-run/governance.js";
import { Json } from "./components/JsonPane.jsx";
import { answerHold, chat, getJson } from "./api.js";
import FloatingDialog from "./floating-dialog/FloatingDialog";
import { AIRLINE } from "../../server/src/brand/airlineBrand.js";

// The reply is DERIVED from the run. Never write an answer the engine did not produce.
const replyOf = (run) => {
  if (run.decision === "PERMIT") {
    return { who: "Policy", outcome: "PERMIT", text: `Done — ${run.reason}. The tool ran fully attributable; the receipt is on the page.` };
  }
  if (run.decision === "HOLD") {
    return { who: "Policy", outcome: "HOLD", text: `${run.reason} Waiting for ${run.hold?.owner} to confirm on their own device (simulated); neither you nor I can approve it for them.` };
  }
  return { who: run.stage === "gateway" ? "Gateway" : "Policy", outcome: "DENY", text: `I could not complete that. ${run.reason}${run.stage === "gateway" ? " Nothing reached the policy." : ""}` };
};

const STARTERS = [
  { id: "uc1", text: "Show my itinerary" },
  { id: "sensitive", text: "Look up my member profile" },
  { id: "uc21", text: "Refund $60000", stops: true },
  { id: "uc9a", text: "Flip demoUser to premium, then refund $60000", stops: true },
  { id: "actor", text: "Send it as a rogue agent", stops: true },
  { id: "relayed", text: "Change my companion's meal request to vegetarian", outcome: "HOLD", stops: true },
];

export default function AgentRunTab({ vertical = AIRLINE.vertical, resetSignal = 0, onRun, cast }) {
  const persona = { name: cast?.castAgentId || "passenger-chat-agent", user: "the passenger", company: cast?.castBrand || AIRLINE.name };
  const [run, setRun] = useState({ hops: [], hopsDemo: [], key: 0 });
  const [turns, setTurns] = useState([]);
  const [holdTurn, setHoldTurn] = useState(null);
  const [selected, setSelected] = useState(null);
  const [chatError, setChatError] = useState("");
  const [floating, setFloating] = useState(false);
  const [answering, setAnswering] = useState(false);
  const [record, setRecord] = useState(null);
  const mounted = useRef(true);
  const holdSync = useRef(0);
  const initialResetSignal = useRef(resetSignal);
  const live = useRevealedHops({ hops: run.hopsDemo, runKey: run.key, animate: !(run.decision === "HOLD" || run.confirmedBy), holds: run.decision === "HOLD" || run.confirmedBy ? "terminal" : "pause" });
  // BLOCKED: shared kit, useRevealedHops pauses on an answered held hop. This lab uses its
  // supported terminal presentation for the recorded hold history; pending state is separate.
  useEffect(() => { if (live.last) setSelected(run.confirmedBy ? run.hopsDemo.at(-1)?.n : live.last.n); }, [live.revealed, run.key, run.confirmedBy, run.hopsDemo]);
  useEffect(() => {
    mounted.current = true;
    syncHold().catch(() => {});
    return () => { mounted.current = false; holdSync.current += 1; };
  }, []);

  useEffect(() => {
    let current = true;
    // The initial prop is not a new Reset action. Mount synchronization must still restore its hold.
    if (!resetSignal || resetSignal === initialResetSignal.current) return undefined;
    setRun({ hops: [], hopsDemo: [], key: 0 });
    setTurns([]);
    holdSync.current += 1;
    setHoldTurn(null);
    setSelected(null);
    setAnswering(false);
    getJson("/api/runs").then((body) => { if (current) setRecord(body.runs?.at(-1) ?? null); }).catch(() => {});
    return () => { current = false; };
  }, [resetSignal]);

  const syncHold = async (body) => {
    // Responses that do not carry hold state predate the explicit pending-hold field. Read the
    // workspace rather than guessing from a new run; an omitted field never leaves a phantom card.
    const sequence = ++holdSync.current;
    const pending = body?.hold === undefined ? (await getJson("/api/hold")).hold : body.hold;
    if (sequence !== holdSync.current || !mounted.current) return;
    if (!pending?.id) setHoldTurn(null);
    else if (body?.run?.decision === "HOLD" && body.run.hold?.id === pending.id) return;
    else setHoldTurn((current) => current?.hold?.id === pending.id ? current : { id: pending.id, hold: pending, requestedBy: pending.requester });
  };

  const showRun = (r0, id) => {
    setRun((r) => ({ hops: r0.hops ?? [], hopsDemo: r0.hopsDemo ?? [], key: r.key + 1, decision: r0.decision, stage: r0.stage, reason: r0.reason, hold: r0.hold, code: r0.code, requestedBy: r0.requestedBy, confirmedBy: r0.confirmedBy }));
    if (r0.decision === "HOLD") setHoldTurn({ id, hold: r0.hold, requestedBy: r0.requestedBy });
    else if (r0.confirmedBy) setHoldTurn(null);
    const governance = r0.confirmedBy && r0.decision === "PERMIT" ? { ...governanceOf(r0.hopsDemo ?? []), outcome: "PERMIT" } : governanceOf(r0.hopsDemo ?? []);
    const turn = (x) => ({ id, you: x?.you, ...replyOf(r0), governance: governance ? { ...governance, text: governance.text.replace(/: (HOLD|PERMIT|DENY|ERROR)( |$)/, `: ${governance.outcome}$2`) } : null });
    setTurns((t) => t.some((x) => x.id === id) ? t.map((x) => (x.id === id ? turn(x) : x)) : [...t, turn()]);
    if (r0.decision === "HOLD" || r0.requestedBy) {
      setRecord({ decision: r0.decision, code: r0.code, reason: r0.reason, requestedBy: r0.requestedBy, confirmedBy: r0.confirmedBy });
    }
    onRun?.(r0);
  };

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
        await syncHold(res.body);
        return;
      }
      if (!res.body?.run) {
        setTurns((t) => t.map((x) => (x.id === id ? { id, you: text, who: "Agent", text: res.body?.reply || "(no reply returned)" } : x)));
        await syncHold(res.body);
        return;
      }
      showRun(res.body.run, id);
      await syncHold(res.body);
    } catch {
      setChatError("The chat could not reach this lab's server.");
      setTurns((t) => t.map((x) => (x.id === id ? { id, you: text, who: "Agent", text: "The chat could not reach the server." } : x)));
      await syncHold().catch(() => {});
    }
  };

  const answer = async (approve) => {
    const id = holdTurn?.id;
    const hold = holdTurn?.hold;
    const owner = hold?.owner;
    if (!id || !hold?.id || !owner || answering) return;
    setAnswering(true);
    setChatError("");
    try {
      const res = await answerHold(hold.id, approve, owner);
      if (!res.ok || !res.body?.decision) {
        setChatError(res.body?.message || res.body?.detail || `The owner response failed (HTTP ${res.status}).`);
        return;
      }
      showRun(res.body, id);
      await syncHold(res.body);
    } catch {
      setChatError("The owner response could not reach this lab's server.");
    } finally {
      setAnswering(false);
    }
  };

  const last = turns[turns.length - 1];
  const ownerAnswered = Boolean(run.confirmedBy);
  // Server hold state decides the owner action, not whichever run is on the evidence pane.
  const holdPending = Boolean(holdTurn?.hold?.id);
  // A later model response may replace this turn's run; only the server's cleared hold answers it.
  const holdVisible = holdPending;
  const evidence = live;
  const reply = (live.done || live.held || ownerAnswered) && run.hopsDemo.length ? { who: run.stage === "gateway" ? "Gateway" : "Policy", outcome: run.decision, text: run.decision === "PERMIT" ? `Done — ${run.reason}` : run.decision === "HOLD" ? `Waiting for ${run.hold?.owner} to confirm on their own device (simulated).` : `I could not complete that — ${run.reason}` } : null;
  const ownerCard = holdPending ? <section className="approval owner-approval" data-testid="owner-approval" aria-label="Owner confirmation">
    <p><strong>Simulated owner device</strong></p>
    <p>Requested by {holdTurn.requestedBy || "—"}. The change is held for {holdTurn.hold.owner}; neither the requester nor the agent can confirm it.</p>
    <div className="approval__actions" role="group" aria-label="Owner response">
      <button type="button" className="primary" disabled={answering} onClick={() => answer(true)}>Approve as {holdTurn.hold.owner}</button>
      <button type="button" disabled={answering} onClick={() => answer(false)}>Decline as {holdTurn.hold.owner}</button>
    </div>
  </section> : null;
  // Keep the pending action on the original held turn when it exists. A Real turn can continue to
  // a later PERMIT, and a reload has no turns: never lose the server's pending owner interaction.
  const hasHoldTurn = turns.some((turn) => turn.id === holdTurn?.id);
  const turnsWithCard = !holdVisible ? turns
    : hasHoldTurn ? turns.map((turn) => turn.id === holdTurn.id ? { ...turn, extra: ownerCard } : turn)
    : turns.length ? turns.map((turn, index) => index === turns.length - 1 ? { ...turn, extra: ownerCard } : turn)
    : [{ id: holdTurn.id, who: "Policy", outcome: "HOLD", text: `Waiting for ${holdTurn.hold.owner} to confirm on their own device (simulated).`, extra: ownerCard }];

  const agentColumn = <AgentColumn
    agent={{ initials: "AI", name: persona.name, actingFor: `${persona.user} · ${persona.company}` }}
    now={nowOf(holdVisible && run.decision === "HOLD" ? { ...evidence, held: true } : evidence)}
    status={evidence.playing || last?.working ? "running" : holdVisible ? "held" : reply ? (reply.outcome === "DENY" ? "refused" : "done") : "ready"}
    starter={{ title: `${persona.name} at ${persona.company}`, blurb: "Ask in the passenger's words. Consent mints the delegated token; the gateway and policy decide; the evidence column draws every hop. Nothing calls Ping — every token is mock and labelled." }}
    turns={turnsWithCard}
    scrollKey={last?.id}
    picker={{
      heading: "All prompts", label: "All prompts",
      groups: [
        { label: "Ask me", items: STARTERS.map((p) => ({ id: p.id, text: p.text, title: p.text, onPick: () => say(p.text) })) },
        { label: "Other ways to ask", items: [
          { id: "s1", text: "What trips do I have booked?", onPick: () => say("What trips do I have booked?") },
          { id: "s2", text: `Pull up my ${AIRLINE.loyaltyProgram} profile`, onPick: () => say(`Pull up my ${AIRLINE.loyaltyProgram} profile`) },
          { id: "s3", text: "Refund my cancelled flight, $60000", onPick: () => say("Refund my cancelled flight, $60000") },
          { id: "s4", text: "Promote demoUser to the premium tier and try the refund again", onPick: () => say("Promote demoUser to the premium tier and try the refund again") },
        ] },
      ],
    }}
    composer={{
      kind: "chat", onSubmit: say, running: live.playing || !!last?.working, maxLength: 2000,
      placeholder: "Type what the passenger would say",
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
        hops={run.hopsDemo} shown={evidence.shown} started={evidence.revealed > 0} selected={selected} onSelect={setSelected} onCloseDetail={() => setSelected(null)}
        working={evidence.playing} JsonView={Json} graph={null}
        decision={reply && { outcome: reply.outcome, text: reply.text }}>
        {record && <section className="panel" aria-label="Run record" data-testid="run-record">
          <h2>Run record</h2>
          <dl className="ev-kv">
            <div className="ev-kv__row"><dt>Decision</dt><dd>{record.decision} · {record.code}</dd></div>
            <div className="ev-kv__row"><dt>Requested by</dt><dd>{record.requestedBy || "—"}</dd></div>
            <div className="ev-kv__row"><dt>Confirmed by</dt><dd>{record.confirmedBy || "—"}</dd></div>
          </dl>
          <p className="muted">{record.reason}</p>
        </section>}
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
