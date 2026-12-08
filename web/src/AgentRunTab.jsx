// Agent + Evidence: the agent drives this lab's delegation flow in words. The shared layout owns
// column placement and Start over; every evidence view and the decision belong to the shared kit.
import { useEffect, useRef, useState } from "react";
import AgentColumn from "./agent-run/AgentColumn.jsx";
import EvidenceColumn from "./agent-run/EvidenceColumn.jsx";
import AgentRunLayout from "./agent-run/AgentRunLayout.jsx";
import useRevealedHops from "./agent-run/useRevealedHops.js";
import { nowOf } from "./agent-run/nowLine.js";
import { loadChat, saveChat } from "./agent-run/chatResume.js";
import { governanceOf } from "./agent-run/governance.js";
import { Json } from "./components/JsonPane.jsx";
import { answerHold, chat, getJson } from "./api.js";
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

export default function AgentRunTab({ vertical = AIRLINE.vertical, resetSignal = 0, onRun, onReset, cast, real = false }) {
  const persona = { name: cast?.castAgentId || "passenger-chat-agent", user: "the passenger", company: cast?.castBrand || AIRLINE.name };
  const [run, setRun] = useState({ hops: [], hopsDemo: [], key: 0 });
  const [turns, setTurns] = useState([]);
  const [holdTurn, setHoldTurn] = useState(null);
  const [selected, setSelected] = useState(null);
  const [chatError, setChatError] = useState("");
  const [answering, setAnswering] = useState(false);
  const [recordPref, setRecordPref] = useState(false);
  const mounted = useRef(true);
  const turnsRef = useRef(turns);
  const holdSync = useRef(0);
  const initialResetSignal = useRef(resetSignal);
  // A reset generation renders in the same event that clears the turns, clearing an uncontrolled composer's draft.
  const [composerDraft, setComposerDraft] = useState("");
  const action = useRef(0);
  useEffect(() => { turnsRef.current = turns; saveChat("delegation-lab", turns); }, [turns]);
  const live = useRevealedHops({ hops: run.hopsDemo, runKey: run.key, animate: !(run.decision === "HOLD" || run.confirmedBy), holds: run.decision === "HOLD" || run.confirmedBy ? "terminal" : "pause" });
  // This lab uses the kit's supported terminal presentation for recorded hold history; pending state is separate.
  useEffect(() => { if (live.last) setSelected(run.confirmedBy ? run.hopsDemo.at(-1)?.n : live.last.n); }, [live.revealed, run.key, run.confirmedBy, run.hopsDemo]);
  useEffect(() => {
    mounted.current = true;
    syncHold().catch(() => {});
    return () => { mounted.current = false; holdSync.current += 1; action.current += 1; };
  }, []);

  useEffect(() => {
    // The shared Top Menu Reset already denied a live hold before clearing the conversation.
    // Refresh the owner card without fetching or replaying old run evidence.
    if (!resetSignal || resetSignal === initialResetSignal.current) return undefined;
    syncHold().catch(() => {});
    return undefined;
  }, [resetSignal]);

  const syncHold = async (body) => {
    // The workspace is authoritative: a response that omits a hold never leaves a phantom approval card.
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
    if (r0.decision === "HOLD" || r0.requestedBy) setRecordPref(true);
    onRun?.(r0);
  };

  const say = async (text) => {
    const id = Date.now();
    const request = ++action.current;
    setChatError("");
    setTurns((t) => [...t, { id, you: text, working: true }]);
    setSelected(null);
    try {
      const res = await chat({ message: text });
      if (request !== action.current) return; // Start over never applies an older model response to the fresh chat.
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
      if (request !== action.current) return;
      setChatError("The chat could not reach this lab's server.");
      setTurns((t) => t.map((x) => (x.id === id ? { id, you: text, who: "Agent", text: "The chat could not reach the server." } : x)));
      await syncHold().catch(() => {});
    }
  };

  const answer = async (approve) => {
    const id = holdTurn?.id;
    const hold = holdTurn?.hold;
    const owner = hold?.owner;
    if (!id || !hold?.id || !owner || answering) return false;
    setAnswering(true);
    setChatError("");
    try {
      const res = await answerHold(hold.id, approve, owner);
      if (!res.ok || !res.body?.decision) {
        setChatError(res.body?.message || res.body?.detail || `The owner response failed (HTTP ${res.status}).`);
        return false;
      }
      showRun(res.body, id);
      await syncHold(res.body);
      return true;
    } catch {
      setChatError("The owner response could not reach this lab's server.");
      return false;
    } finally {
      setAnswering(false);
    }
  };

  const startOver = async () => {
    // The shared layout calls this only after a live hold was denied successfully. Server failure
    // therefore leaves the run and conversation visible instead of pretending the reset happened.
    const ok = onReset ? await onReset().catch(() => false) : true;
    if (!ok) {
      // The canonical kit clears its stored chat before awaiting this callback. Restore only
      // this lab's own bounded, shown-text snapshot; the visible run and conversation stay put.
      saveChat("delegation-lab", turnsRef.current);
      await syncHold().catch(() => {});
      return false;
    }
    if (!mounted.current) return false;
    action.current += 1;
    holdSync.current += 1;
    setRun({ hops: [], hopsDemo: [], key: 0 });
    setTurns([]);
    setHoldTurn(null);
    setSelected(null);
    setChatError("");
    setAnswering(false);
    setRecordPref(false);
    setComposerDraft("");
    return true;
  };

  const last = turns[turns.length - 1];
  const ownerAnswered = Boolean(run.confirmedBy);
  const holdPending = Boolean(holdTurn?.hold?.id);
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
  const hasHoldTurn = turns.some((turn) => turn.id === holdTurn?.id);
  const turnsWithCard = !holdPending ? turns
    : hasHoldTurn ? turns.map((turn) => turn.id === holdTurn.id ? { ...turn, extra: ownerCard } : turn)
    : turns.length ? turns.map((turn, index) => index === turns.length - 1 ? { ...turn, extra: ownerCard } : turn)
    : [{ id: holdTurn.id, who: "Policy", outcome: "HOLD", text: `Waiting for ${holdTurn.hold.owner} to confirm on their own device (simulated).`, extra: ownerCard }];

  return (
    <AgentRunLayout
      labId="delegation-lab"
      onStartOver={startOver}
      denyHeld={() => answer(false)}
      heldAt="the simulated owner device"
      agent={<AgentColumn
        agent={{ initials: "AI", name: persona.name, actingFor: `${persona.user} · ${persona.company}` }}
        now={nowOf(holdPending && run.decision === "HOLD" ? { ...evidence, held: true } : evidence)}
        status={evidence.playing || last?.working ? "running" : holdPending ? "held" : reply ? (reply.outcome === "DENY" ? "refused" : "done") : "ready"}
        starter={{ title: `${persona.name} at ${persona.company}`, blurb: `${cast?.castStarterBlurb || "Ask in the passenger's words."} ${real
          ? "A configured model chooses this lab's delegation flow; its gateway and mock policy decide. The evidence column draws every hop, with credentials redacted. No Ping system is called."
          : "Consent mints the delegated token; the gateway and policy decide; the evidence column draws every hop. Nothing calls Ping — every token is mock and labelled."}` }}
        turns={turnsWithCard}
        scrollKey={last?.id}
        live={live}
        picker={{ label: "All prompts", fillInput: true, groups: [
          { label: "Try a prompt", items: STARTERS.filter((p) => !p.stops).map((p) => ({ id: p.id, text: p.text, onPick: () => say(p.text) })) },
          { label: "Try a case that stops", items: STARTERS.filter((p) => p.stops).map((p) => ({ id: p.id, text: p.text, onPick: () => say(p.text) })) },
        ] }}
        composer={{
          kind: "chat", value: composerDraft, onChange: setComposerDraft, onSubmit: () => say(composerDraft), running: live.playing || !!last?.working, maxLength: 2000,
          placeholder: "Type what the passenger would say",
        }}
      />}
      evidence={<EvidenceColumn
        hops={run.hopsDemo} shown={evidence.shown} started={evidence.revealed > 0} selected={selected} onSelect={setSelected} onCloseDetail={() => setSelected(null)}
        working={evidence.playing} JsonView={Json} graph={null} real={real}
        onReplay={undefined} saveTurns={turns.slice(-1)} runKey={run.key}
        headerExtra={<button type="button" className="evcol__act" aria-pressed={recordPref} data-testid="owner-run-record" onClick={() => setRecordPref((value) => !value)}>Owner record</button>}
        decision={reply && { outcome: reply.outcome, text: reply.text }}>
        {chatError && <p className="app-error" role="alert" data-testid="chat-error">{chatError}</p>}
        {recordPref && <section className="panel" aria-label="Owner confirmation record" data-testid="owner-record">
          <h2>Owner confirmation</h2>
          <dl className="kv">
            <dt>Decision</dt><dd>{run.decision || "—"} · {run.code || "—"}</dd>
            <dt>Requested by</dt><dd>{run.requestedBy || "—"}</dd>
            <dt>Confirmed by</dt><dd>{run.confirmedBy || "—"}</dd>
          </dl>
          <p className="muted">{run.reason || "No owner confirmation has run."}</p>
        </section>}
        <section className="panel" aria-label="How delegated authorization works" data-testid="agent-explainer">
          <h2>One request, a chain of evidence</h2>
          <p>Consent binds the passenger to the agent. The gateway validates that chain before policy checks the live directory, tier and tool. Pick any step to inspect the request, response and decision. Every token is mock; {real ? "the configured model is the only external upstream." : "no upstream is contacted."}</p>
        </section>
      </EvidenceColumn>} />
  );
}
