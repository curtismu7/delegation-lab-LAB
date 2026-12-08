// Scenario 8's lab-owned hold store and evidence adapter. The same functions serve /api/tool,
// /api/hold, Mock chat and the stubbed Real tool. No live directory, CIBA or tenant call.
import { randomUUID } from 'node:crypto';
import { DEFAULT_TIER, PREMIUM_GROUP, evaluatePolicy, validateToken } from './delegation.js';
import { buildHops, newTrace } from './trace.js';
import { hopsOf } from './hopsOf.js';

const error = (status, code, message) => Object.assign(new Error(message), { status, code });
const retainToken = (token) => Object.fromEntries(['iss', 'sub', 'act', 'aud', 'scope', 'iat', 'exp'].filter((key) => token?.[key] !== undefined).map((key) => [key, token[key]]));
// The gateway/policy run retains its claims object, without inventing a JWS or any protocol hop.
const withClaims = (run, token) => ({ ...run, token: retainToken(token) });
const resultFor = (run, mode) => ({ ...run, hopsDemo: hopsOf(run, { mode }) });
const groupsFor = (state, user) => (state.directory.groupsOf(user));
const tierFor = (groups) => groups.includes(PREMIUM_GROUP) ? 'Premium' : DEFAULT_TIER;
const authorizedActorsFor = (cast) => [...new Set([cast.castClientId, 'demo-agent', 'passenger-chat-agent'])];

export function evaluateForUser(workspaces, workspaceId, { token, tool, amount = null, forUser = null, cast, traceParent = null, mode = 'mock', now = Date.now } = {}) {
  const state = workspaces.state(workspaceId);
  const directory = state.directory;
  const groups = groupsFor(state, token.sub);
  const verdict = evaluatePolicy({ token, groups, tool, amount, forUser, directory });
  if (verdict.decision !== 'HOLD') {
    const decision = verdict.decision;
    const code = verdict.code ?? null;
    workspaces.record(workspaceId, { tool, amount, decision, code, reason: verdict.reason, receipt: null, blocked: code });
    const trace = newTrace(traceParent);
    const stage = decision === 'PERMIT' ? 'policy-permit' : 'policy-deny';
    const hops = buildHops({ trace, cast, stage, code, reason: verdict.reason, tool, amount, tier: tierFor(groups), user: token.sub, act: token.act, groups, token });
    return resultFor(withClaims({ ok: decision === 'PERMIT', headline: `${decision} · ${code ?? decision.toLowerCase()}`, kind: 'tool',
      decision, stage: 'policy', code, reason: verdict.reason, tool, amount, user: token.sub, actor: token.act?.sub, forUser,
      groups, tier: tierFor(groups), traceId: trace.traceId, hops }, token), mode);
  }
  // A relayed owner hold always requires delegation. Non-HOLD tools keep validateToken's normal
  // handling of a non-delegated token and produce their usual decision, evidence and run record.
  if (token?.act == null) throw error(401, 'invalid_act', 'A relayed owner hold requires a delegated act claim.');
  if (state.hold) throw error(409, 'hold_pending', 'Another relayed change is already waiting for its owner.');
  const owner = verdict.owner;
  const originalTrace = newTrace(traceParent);
  const groupsSnapshot = [...groups];
  const hops = buildHops({ trace: originalTrace, cast, stage: 'policy-hold', code: verdict.code, reason: verdict.reason,
    tool, amount, tier: tierFor(groups), user: token.sub, act: token.act, groups: groupsSnapshot, owner, token });
  const hold = { id: randomUUID(), requester: token.sub, owner, tool, actor: token.act?.sub, forUser: owner, amount, claims: retainToken(token),
    tier: tierFor(groups), groups: groupsSnapshot, aud: token.aud, exp: token.exp, traceId: originalTrace.traceId, hops, createdAt: now() };
  state.hold = hold;
  workspaces.record(workspaceId, { tool, amount, decision: 'HOLD', code: verdict.code, reason: verdict.reason, receipt: null,
    blocked: verdict.code, holdId: hold.id, requestedBy: token.sub, forUser: owner });
  return resultFor(withClaims({ ok: false, headline: `HOLD · ${verdict.code}`, kind: 'tool', decision: 'HOLD', stage: 'policy', code: verdict.code,
    reason: verdict.reason, tool, amount, user: token.sub, actor: token.act?.sub, forUser: owner, groups: groupsSnapshot, tier: hold.tier,
    requestedBy: token.sub, hold: { id: hold.id, owner }, traceId: hold.traceId, hops }, token), mode);
}

export function answerForUser(workspaces, workspaceId, { id, approve, as, cast, mode = 'mock', now = Date.now } = {}) {
  const state = workspaces.state(workspaceId);
  const hold = state.hold;
  if (!hold || hold.id !== id) throw error(404, 'no_such_hold', 'No pending hold has that id in this workspace.');
  if (as !== hold.owner) throw error(403, 'not_owner', `Only ${hold.owner} can answer this hold.`);
  // Pending holds on an older in-process server cannot be upgraded into evidence: absent claims stay absent.
  const token = hold.claims ? { ...hold.claims, act: { ...hold.claims.act, sub: hold.actor } } : { sub: hold.requester, act: { sub: hold.actor }, aud: hold.aud, exp: hold.exp };
  const groups = groupsFor(state, hold.requester);
  const tier = tierFor(groups);
  // Approval is not a cached permit: re-read the directory and validate the requester again.
  const gate = approve ? validateToken(token, { authorizedActors: authorizedActorsFor(cast), upstreamAudiences: ['mcp-weather.internal'], now }) : null;
  const current = approve && gate.valid
    ? evaluatePolicy({ token, groups, tool: hold.tool, amount: hold.amount, forUser: hold.owner, directory: state.directory }) : null;
  const stillAllowed = current?.decision === 'HOLD' && current.owner === hold.owner;
  const decision = approve && (!gate.valid || !stillAllowed) ? 'DENY' : approve ? 'PERMIT' : 'DENY';
  const code = decision === 'DENY' && approve ? (gate.valid ? current.code : gate.code) : approve ? 'owner_confirmed' : 'owner_declined';
  const reason = decision === 'DENY' && approve ? (gate.valid ? current.reason : gate.reason)
    : approve ? `${hold.owner} confirmed the relayed change on their own device (simulated).` : `${hold.owner} declined the relayed change on their own device (simulated).`;
  const trace = { traceId: hold.traceId, span: () => randomUUID().replaceAll('-', '').slice(0, 16) };
  const answer = buildHops({ trace, cast, stage: approve ? 'owner-approved' : 'owner-declined', code, reason, tool: hold.tool, amount: hold.amount,
    tier, user: hold.requester, act: token.act, groups, owner: hold.owner, ownerOnly: true });
  const hops = [...hold.hops, ...answer.map((hop, i) => ({ ...hop, n: hold.hops.length + i + 1 }))];
  workspaces.record(workspaceId, { tool: hold.tool, amount: hold.amount, decision, code, reason, receipt: null, blocked: decision === 'PERMIT' ? null : code,
    holdId: hold.id, requestedBy: hold.requester, confirmedBy: hold.owner, forUser: hold.owner });
  state.hold = null;
  return resultFor(withClaims({ ok: decision === 'PERMIT', headline: `${decision} · ${code}`, kind: 'tool', decision, stage: 'policy', code, reason,
    tool: hold.tool, amount: hold.amount, user: hold.requester, actor: hold.actor, forUser: hold.owner, groups, tier,
    requestedBy: hold.requester, confirmedBy: hold.owner, hold: { id: hold.id, owner: hold.owner }, traceId: hold.traceId, hops }, token), mode);
}
