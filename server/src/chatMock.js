// The Mock chat agent: a fully OFFLINE interpreter over this lab's own delegation flow. It reads the
// visitor's message, maps it to one consent + gated tool call, and answers with what the gateway and
// policy decided. No model is called; netguard stays at zero attempts (rule 1).
// Tokens and directory flips are per workspace, shared with the page and the owner-hold store.
import { mintDelegatedToken, validateToken, TIERS } from './delegation.js';
import { VERTICALS, DEFAULT_VERTICAL } from './cast.js';
import { buildHops, newTrace } from './trace.js';
import { hopsOf } from './hopsOf.js';
import { AGENT_LIMITS as CHAT_LIMITS } from './chatAgent.js';
import { answerForUser, evaluateForUser } from './ownerHold.js';

const DEMO_AGENT = 'passenger-chat-agent';
const DEMO_USER = 'demoUser';
const PREMIUM_USER = 'premiumUser';
const UPSTREAM_AUDIENCES = ['mcp-weather.internal'];
const tokens = new Map();
const cast = VERTICALS[DEFAULT_VERTICAL] ?? VERTICALS.airlines;
export const resetTurn = (workspaceId) => tokens.delete(workspaceId);

const TOOL_ALIASES = [
  { re: /itinerar|trip|booking.*show|show.*booking|flight/, tool: cast.castReadTool, label: 'the read tool' },
  { re: /profile|member|pingair miles|skymiles|loyalty|status/, tool: cast.castSensitiveTool, label: 'the sensitive read tool' },
  { re: /refund|wire|withdraw|transfer|payout/, tool: cast.castWriteTool, label: 'the premium write tool' },
  { re: /companion|companionuser|for someone else|for another/, tool: cast.castOwnerTool, label: 'the owner-confirmed change tool' },
];
const AMOUNT = /(?:\$\s?|usd\s?|amount\s+)?([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:usd|dollars?\b|\$)?/i;

export function interpret(message) {
  const m = String(message ?? '');
  const low = m.toLowerCase();
  const out = { consent: /consent|approve|delegate|let the agent|allow the agent/.test(low), reset: /\breset\b|\bstart over\b/.test(low), flip: /flip|promote|premium.*group|add.*premium|grant premium/.test(low), unflip: /demote|remove.*premium|revoke premium|drop.*premium/.test(low) };
  const toolHit = TOOL_ALIASES.find(a => a.re.test(low));
  out.tool = toolHit?.tool ?? null;
  const amt = m.match(AMOUNT);
  if (amt) { const n = Number(amt[1].replace(/,/g, '')); if (Number.isFinite(n) && n >= 0) out.amount = n; }
  out.user = /premium user|premiumUser/i.test(m) ? PREMIUM_USER : (/demo ?user/i.test(m) ? DEMO_USER : null);
  if (/companion|companionuser|for someone else|for another/.test(low)) out.forUser = 'companionUser';
  const answer = low.match(/^\s*companionuser\s+(approves?|declines?)\s*$/);
  if (answer) out.ownerAnswer = { as: 'companionUser', approve: answer[1].startsWith('approve') };
  if (/another actor|unknown actor|rogue actor|unregistered agent|rogue agent/.test(low)) out.rogueActor = true;
  return out;
}

function sentence(res) {
  if (res.decision === 'PERMIT') return `PERMIT — ${res.reason}`;
  return `${res.decision} at the ${res.stage} stage — ${res.reason}`;
}

function deniedBeforePolicy({ token, gate, tool, amount }) {
  const trace = newTrace(null);
  const hops = buildHops({ trace, cast, stage: 'gateway', code: gate.code, reason: gate.reason, tool, amount, tier: null });
  return {
    reply: `DENY at the gateway stage — ${gate.reason} The token was minted with act=${token.act.sub}, and the actor allow-list only names ${DEMO_AGENT}. This is the actor check (UC1's chain, UC9's neighbour): consent alone does not make an agent trusted.`,
    run: { ok: false, headline: `DENY · ${gate.code}`, kind: 'tool', tool, amount, decision: 'DENY', stage: 'gateway', code: gate.code, reason: gate.reason, hops, hopsDemo: hopsOf({ hops, decision: 'DENY', stage: 'gateway', reason: gate.reason, tool, amount, tier: null }, { mode: 'mock' }), token: { sub: token.sub, act: token.act, aud: token.aud, exp: token.exp } },
  };
}

function reset(workspaces, workspaceId) {
  tokens.delete(workspaceId);
  const hold = workspaces.resetWorkspace(workspaceId);
  if (hold) workspaces.record(workspaceId, { tool: hold.tool, amount: hold.amount, decision: 'DENY', code: 'reset_while_held', blocked: 'reset_while_held',
    reason: `Start over denied the pending change for ${hold.owner} before clearing the workspace.`, receipt: null,
    holdId: hold.id, requestedBy: hold.requester, confirmedBy: hold.owner, forUser: hold.owner });
  return { reply: `Reset: the delegated token is gone${hold ? `; the pending change was DENY reset_while_held for ${hold.owner}` : ''} and the directory is back to demoUser, premiumUser and companionUser. What next?` };
}

// One turn: consent (if no live token or the user/actor changed), then the gated call.
export function mockTurn({ message, history, workspaces, workspaceId = 'default' } = {}) {
  if (typeof message !== 'string') return { error: { status: 400, code: 'bad_message', message: 'message must be text.' } };
  if (message.length > CHAT_LIMITS.messageChars) return { error: { status: 400, code: 'bad_message', message: `A message longer than ${CHAT_LIMITS.messageChars} characters is refused.` } };
  const trimmed = message.trim();
  if (!trimmed) return { error: { status: 400, code: 'bad_message', message: 'The message is empty.' } };
  if (!workspaces) return { error: { status: 500, code: 'workspace_store_missing', message: 'The workspace store is not configured.' } };
  workspaces.state(workspaceId);

  if (/^\s*(help|what can|how do|commands?)\b/i.test(trimmed)) {
    return { reply: [
      'I run this lab\'s delegation flow for you — consent mints the delegated token, then the gateway and policy decide, exactly like the page\'s Run.',
      'Say: "show my itinerary" (UC1), "look up my member profile" (the sensitive read), "refund $60000" (UC21, over the Standard ceiling), "flip premiumUser to premium, then run the premium write with amount 500 as premiumUser", "flip demoUser to premium" (UC9A), or "send it as a rogue agent" (actor allow-list).',
      'demoUser and premiumUser both start Standard; only an explicit directory flip grants premiumTier.',
      'For scenario 8 say "change my companion\'s meal request to vegetarian", then "companionUser approves" or "companionUser declines".',
      'The cast: read tool get_itinerary, sensitive read get_member_profile, premium write issue_refund. Say "reset" to start over.',
    ].join(' ') };
  }

  const plan = interpret(trimmed);
  if (plan.reset) return reset(workspaces, workspaceId);
  if (plan.ownerAnswer) {
    const hold = workspaces.state(workspaceId).hold;
    try {
      const run = answerForUser(workspaces, workspaceId, { id: hold?.id, ...plan.ownerAnswer, cast, mode: 'mock' });
      return { reply: sentence(run), run };
    } catch (e) {
      return { error: { status: e.status || 500, code: e.code || 'internal_error', message: e.message } };
    }
  }
  if ((plan.flip || plan.unflip) && !plan.tool) {
    const user = plan.user ?? DEMO_USER;
    const groups = workspaces.state(workspaceId).directory.setMembership(user, { inGroup: true, premium: plan.flip });
    return { reply: `Directory flipped: ${user} is now in [${groups.join(', ') || 'no groups'}]. The very next call reads this (UC9A — no cache, no re-login).`, run: { kind: 'flip', user, groups } };
  }
  if (plan.flip || plan.unflip) workspaces.state(workspaceId).directory.setMembership(plan.user ?? DEMO_USER, { inGroup: true, premium: plan.flip });

  const tool = plan.tool ?? cast.castReadTool;
  const amount = plan.amount ?? (tool === cast.castWriteTool ? 100 : null);
  const user = plan.user ?? DEMO_USER;
  const agent = plan.rogueActor ? 'not-a-registered-agent' : DEMO_AGENT;
  // Naming premiumUser does not promote them: chat and page share this directory.
  const current = tokens.get(workspaceId);
  const expired = current && typeof current.exp === 'number' && current.exp <= Math.floor(Date.now() / 1000);
  const token = !current || current.sub !== user || current.act.sub !== agent || expired
    ? mintDelegatedToken({ userSub: user, agentClientId: agent }) : current;
  tokens.set(workspaceId, token);
  const gate = validateToken(token, { authorizedActors: [DEMO_AGENT], upstreamAudiences: UPSTREAM_AUDIENCES, now: () => Date.now() });
  if (!gate.valid) return deniedBeforePolicy({ token, gate, tool, amount });

  try {
    const run = evaluateForUser(workspaces, workspaceId, { token, tool, amount, forUser: plan.forUser, cast, mode: 'mock' });
    run.token.exp = token.exp;
    const extras = [];
    if (run.decision === 'PERMIT') extras.push(`The agent key's grant covers ${tool}; the receipt is on the page.`);
    else if (run.decision === 'HOLD') extras.push(`Hold ${run.hold.id}: waiting for ${run.hold.owner} to confirm on their own device (simulated). Say "${run.hold.owner} approves" or "${run.hold.owner} declines".`);
    else if (run.code === 'group_entitlement') extras.push('The group gate fires before the tier check: scopes on the token do not matter here (UC9).');
    else if (run.code === 'tier_amount_exceeded') extras.push(`Tier ${run.tier} caps amounts at $${TIERS[run.tier].maxAmountUsd} (UC21). Say "flip demoUser to premium" and run it again — membership expands capability.`);
    else if (run.code === 'tier_tool_not_allowed') extras.push(`Positive least privilege: ${tool} is premium-only (UC21). Flip the user to premium and the same call permits.`);
    return { reply: `${sentence(run)} ${extras.join(' ')}`.trim(), run };
  } catch (e) {
    return { error: { status: e.status || 500, code: e.code || 'internal_error', message: e.message } };
  }
}
