// The Mock chat agent: a fully OFFLINE interpreter over this lab's own delegation flow. It reads the
// visitor's message, maps it to one consent + gated tool call (the same code path the page's Run
// uses), and answers with what the GATEWAY and POLICY decided — the same decision, stage and reason
// the PolicyGate shows. No model is called; netguard stays at zero attempts (rule 1).
// The chat carries its own in-memory state (token, directory) so a turn is one coherent demo: the
// consent, the call, the reply — exactly the steps the page walks, in one turn.
import { mintDelegatedToken, validateToken, evaluatePolicy, createDirectory, TIERS, DEFAULT_TIER, PREMIUM_GROUP } from './delegation.js';
import { VERTICALS, DEFAULT_VERTICAL, fill } from './cast.js';
import { newTrace, buildHops } from './trace.js';
import { hopsOf } from './hopsOf.js';
import { AGENT_LIMITS as CHAT_LIMITS } from './chatAgent.js';

const DEMO_AGENT = 'passenger-chat-agent';
const DEMO_USER = 'demoUser';
const PREMIUM_USER = 'premiumUser';
const UPSTREAM_AUDIENCES = ['mcp-weather.internal'];

const state = { token: null, directory: createDirectory({ members: [DEMO_USER], premiumMembers: [PREMIUM_USER] }) };

export const chatState = {
  reset: () => { state.token = null; state.directory = createDirectory({ members: [DEMO_USER], premiumMembers: [PREMIUM_USER] }); },
  token: () => state.token,
};

const cast = VERTICALS[DEFAULT_VERTICAL] ?? VERTICALS.airlines;

const TOOL_ALIASES = [
  { re: /itinerar|trip|booking.*show|show.*booking|flight/, tool: cast.castReadTool, label: 'the read tool' },
  { re: /profile|member|pingair miles|skymiles|loyalty|status/, tool: cast.castSensitiveTool, label: 'the sensitive read tool' },
  { re: /refund|wire|withdraw|transfer|payout/, tool: cast.castWriteTool, label: 'the premium write tool' },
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
  if (/another actor|unknown actor|rogue actor|unregistered agent|rogue agent/.test(low)) out.rogueActor = true;
  return out;
}

function sentence(res) {
  if (res.decision === 'PERMIT') return `PERMIT — ${res.reason}`;
  return `${res.decision} at the ${res.stage} stage — ${res.reason}`;
}

// One turn: consent (if no live token or the user/actor changed), then the gated call. The reply
// names the decision, the stage, the reason and (for a deny) which check fired — the same words the
// page's PolicyGate shows.
export function mockTurn({ message, history } = {}) {
  if (typeof message !== 'string') return { error: { status: 400, code: 'bad_message', message: 'message must be text.' } };
  if (message.length > CHAT_LIMITS.messageChars) return { error: { status: 400, code: 'bad_message', message: `A message longer than ${CHAT_LIMITS.messageChars} characters is refused.` } };
  const trimmed = message.trim();
  if (!trimmed) return { error: { status: 400, code: 'bad_message', message: 'The message is empty.' } };

  if (/^\s*(help|what can|how do|commands?)\b/i.test(trimmed)) {
    return { reply: [
      'I run this lab\'s delegation flow for you — consent mints the delegated token, then the gateway and policy decide, exactly like the page\'s Run.',
      'Say: "show my itinerary" (UC1), "look up my member profile" (the sensitive read), "refund $60000" (UC21, over the Standard ceiling), "run the premium write with amount 500" as premiumUser, "flip demoUser to premium" (UC9A), or "send it as a rogue agent" (actor allow-list).',
      'The cast: read tool get_itinerary, sensitive read get_member_profile, premium write issue_refund. Say "reset" to start over.',
    ].join(' ') };
  }

  const plan = interpret(trimmed);

  if (plan.reset) { chatState.reset(); return { reply: 'Reset: the delegated token is gone and the directory is back to demoUser + premiumUser (demoUser in "privileged", premiumUser also in "premiumTier"). What next?' }; }

  if (plan.flip || plan.unflip) {
    const user = plan.user ?? DEMO_USER;
    state.directory.setMembership(user, { inGroup: true, premium: plan.flip });
    return { reply: `Directory flipped: ${user} is now in [${state.directory.groupsOf(user).join(', ') || 'no groups'}]. The very next call reads this (UC9A — no cache, no re-login).`, run: { kind: 'flip', user, groups: state.directory.groupsOf(user) } };
  }

  const tool = plan.tool ?? cast.castReadTool;
  const amount = plan.amount ?? (tool === cast.castWriteTool ? 100 : null);
  const user = plan.user ?? DEMO_USER;
  const agent = plan.rogueActor ? 'not-a-registered-agent' : DEMO_AGENT;

  // Re-mint when the user or actor changed, or when the live token has expired (ttl 600s): the
  // consent is a mock exchange, so a fresh token is the same consent, re-minted.
  const expired = state.token && typeof state.token.exp === 'number' && state.token.exp <= Math.floor(Date.now() / 1000);
  if (!state.token || state.token.sub !== user || state.token.act.sub !== agent || expired) {
    state.token = mintDelegatedToken({ userSub: user, agentClientId: agent });
  }
  const gate = validateToken(state.token, { authorizedActors: [DEMO_AGENT], upstreamAudiences: UPSTREAM_AUDIENCES, now: () => Date.now() });
  const trace = newTrace(null);
  if (!gate.valid) {
    const hops = buildHops({ trace, cast, stage: 'gateway', code: gate.code, reason: gate.reason, tool, amount, tier: null });
    return {
      reply: `DENY at the gateway stage — ${gate.reason} The token was minted with act=${state.token.act.sub}, and the actor allow-list only names ${DEMO_AGENT}. This is the actor check (UC1's chain, UC9's neighbour): consent alone does not make an agent trusted.`,
      run: { ok: false, headline: `DENY · ${gate.code}`, kind: 'tool', tool, amount, decision: 'DENY', stage: 'gateway', code: gate.code, reason: gate.reason, hops, hopsDemo: hopsOf({ hops, decision: 'DENY', stage: 'gateway', reason: gate.reason, tool, amount, tier: null }, { mode: 'mock' }), token: { sub: state.token.sub, act: state.token.act, aud: state.token.aud, exp: state.token.exp } },
    };
  }
  const groups = state.directory.groupsOf(state.token.sub);
  const verdict = evaluatePolicy({ groups, tool, amount });
  const tier = groups.includes(PREMIUM_GROUP) ? 'Premium' : DEFAULT_TIER;
  const extras = [];
  if (verdict.decision === 'PERMIT') extras.push(`The agent key's grant covers ${tool}; the receipt is on the page.`);
  else if (verdict.code === 'group_entitlement') extras.push('The group gate fires before the tier check: scopes on the token do not matter here (UC9).');
  else if (verdict.code === 'tier_ceiling') extras.push(`Tier ${tier} caps amounts at $${TIERS[tier].maxAmountUsd} (UC21). Say "flip demoUser to premium" and run it again — membership expands capability.`);
  else if (verdict.code === 'tier_tool') extras.push(`Positive least privilege: ${tool} is premium-only (UC21). Flip the user to premium and the same call permits.`);
  const hops = buildHops({ trace, cast, stage: verdict.decision === 'PERMIT' ? 'policy-permit' : 'policy-deny', code: verdict.code, reason: verdict.reason, tool, amount, tier, user: state.token.sub, act: state.token.act, groups });
  return {
    reply: `${sentence({ decision: verdict.decision, stage: 'policy', reason: verdict.reason })} ${extras.join(' ')}`.trim(),
    run: { ok: verdict.decision === 'PERMIT', headline: `${verdict.decision} · ${verdict.code ?? verdict.decision.toLowerCase()}`, kind: 'tool', tool, amount, decision: verdict.decision, stage: 'policy', code: verdict.code ?? null, reason: verdict.reason, tier, groups, hops, hopsDemo: hopsOf({ hops, decision: verdict.decision, stage: 'policy', reason: verdict.reason, tool, amount, tier, user: state.token.sub, act: state.token.act, groups }, { mode: 'mock' }), token: { sub: state.token.sub, act: state.token.act, aud: state.token.aud, exp: state.token.exp } },
  };
}
