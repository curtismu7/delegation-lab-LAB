// hopsOf: map this lab's own hop records (server/src/trace.js buildHops) to demo-hop/1, enriched
// through the vendored hop-detail contract. Same decisions, same text; nothing invented. The old
// hop shape stays in the API response so the existing PolicyGate/diagram UI keeps working.
import { enrichHop, redact } from './vendor/hopDetail.mjs';
import catalog from './vendor/hop-catalog.json' with { type: 'json' };

// Actor ids the evidence lanes.js knows. This lab's cast: agent, gateway, authz (policy), directory, tool.
const ACTOR = { agent: 'agent', gateway: 'gateway', authz: 'policy', directory: 'policy', tool: 'mcp' };

const parse = (text, fallback) => {
  // The lab's hop request/response are display strings (headers + body). Keep them as text bodies —
  // the evidence views render a request/response object with a `body` string fine.
  return { body: String(text ?? fallback ?? '') };
};

function verdictFor(hop, result) {
  // The policy finished deciding HOLD. Only the tool hop pauses for its owner, so the reveal
  // continues through the tool-held and owner-request evidence in an unanswered run.
  if (/^HOLD(?:\n|$)/.test(hop.response)) return 'ok';
  if (/HELD:/.test(hop.response)) return 'held';
  // An answered owner request is complete, not a cached permit: approval can still fail revalidation.
  if (/WAITING:/.test(hop.response)) return result.confirmedBy ? 'ok' : 'held';
  if (/DECLINED/.test(hop.response)) return 'deny';
  if (/^Owner answered:/.test(hop.label)) return hop.response.includes('owner_confirmed') ? 'ok' : 'deny';
  if (/APPROVED/.test(hop.response)) return 'ok';
  if (hop.label.startsWith('DENY:')) return 'deny';
  if (hop.label.startsWith('Refused') || /REJECTED/.test(hop.response)) return 'deny';
  if (/HTTP\/1.1 401/.test(hop.response)) return 'deny';
  // A permitted run: the call reached the gateway, the gateway validated, the policy decided.
  if (/^valid:/.test(hop.response)) return 'ok';
  if (/PERMIT/.test(hop.response)) return 'ok';
  if (/^groups:/.test(hop.response)) return 'ok'; // the directory was read for this decision
  if (/^POST https/.test(hop.request)) return 'ok'; // the call was made (the verdict lands on the policy hop)
  if (/DENY/.test(hop.response)) return 'deny';
  return 'skip';
}

function kindFor(hop, result) {
  if (/Consent/.test(hop.label)) return 'consent';
  if (hop.label.startsWith('Agent calls')) return 'tool-call';
  if (hop.label.startsWith('Gateway validates')) return 'gateway-check';
  if (hop.label.startsWith('Policy evaluates')) return 'policy-check';
  if (hop.label.startsWith('Directory read')) return 'policy-check';
  if (hop.label.startsWith('Refused at the gateway')) return 'tool-refused';
  if (hop.label.startsWith('PERMIT: dispatch')) return 'tool-dispatched';
  if (hop.label.startsWith('Refused at the policy')) return 'tool-refused';
  if (hop.label.startsWith('HOLD:')) return 'tool-held';
  if (hop.label.startsWith('Ask ')) return 'ciba-authorize';
  if (hop.label.startsWith('Owner answered:')) return 'ciba-poll';
  if (hop.label.startsWith('PERMIT after owner confirmation')) return 'tool-dispatched';
  if (hop.label.startsWith('DENY:')) return 'tool-refused';
  if (hop.label.startsWith('Tool answered')) return 'agent-reply';
  return 'api-call';
}

function decisionOf(hop, result) {
  if (/HELD:|WAITING:/.test(hop.response)) return { outcome: 'HOLD', by: 'policy', reasons: [hop.response] };
  if (/DECLINED/.test(hop.response)) return { outcome: 'DENY', by: 'policy', reasons: [hop.response] };
  if (/APPROVED/.test(hop.response)) return { outcome: 'PERMIT', by: 'policy', reasons: [hop.response] };
  if (/REJECTED|401/.test(hop.response)) return { outcome: 'DENY', by: 'gateway', reasons: [result.reason] };
  if (/PERMIT|DENY/.test(hop.response)) return { outcome: /PERMIT/.test(hop.response) ? 'PERMIT' : 'DENY', by: 'policy', reasons: [result.reason] };
  return null;
}

function kvOf(hop, result) {
  const kv = [];
  if (result.tool) kv.push(['tool', result.tool]);
  if (result.amount != null) kv.push(['amount', `$${result.amount}`]);
  if (result.tier) kv.push(['tier', result.tier]);
  if (result.groups) kv.push(['groups', `[${result.groups.join(', ')}]`]);
  return kv;
}

// run: { hops (this lab's shape), decision, stage, reason, tool, amount, tier, user, act, groups, mode }
export function hopsOf(run, { mode = 'mock' } = {}) {
  return run.hops.map((h) => enrichHop(
    {
      n: h.n,
      // The existing textual evidence stays intact; the claims below are the retained decoded data.
      kind: kindFor(h, run),
      label: h.label,
      from: ACTOR[h.from] ?? h.from,
      to: ACTOR[h.to] ?? h.to,
      verdict: verdictFor(h, run),
      mock: mode === 'mock',
      traceparent: h.traceparent,
      request: { ...parse(h.request), ...(h.claims ? { claims: redact(h.claims, '', mode === 'mock' ? 'raw' : 'redact') } : {}) },
      response: parse(h.response),
    },
    catalog,
    {
      decision: decisionOf(h, run),
      kv: kvOf(h, run),
    },
    { tokens: mode === 'mock' ? 'raw' : 'redact' },
  ));
}
