import { hopsOf } from '../server/src/hopsOf.js';
import { buildHops } from '../server/src/trace.js';
import { validateHop } from '../server/src/vendor/hopDetail.mjs';
import { readFileSync } from 'node:fs';
const catalog = JSON.parse(readFileSync(new URL('../server/src/vendor/hop-catalog.json', import.meta.url), 'utf8'));
const trace = { traceId: 'a'.repeat(32), span: () => 'b'.repeat(16) };
import { AIRLINE } from '../server/src/brand/airlineBrand.js';

const cast = { castHost: AIRLINE.host };
for (const stage of ['policy-permit', 'gateway', 'policy-deny']) {
  const hops = buildHops({ trace, cast, stage, code: stage === 'gateway' ? 'unauthorized_actor' : stage === 'policy-deny' ? 'tier_tool' : null, reason: 'reason text', tool: 'get_itinerary', amount: stage === 'policy-deny' ? 60000 : null, tier: 'Standard', user: 'demoUser', act: { sub: 'passenger-chat-agent' }, groups: ['privileged'] });
  const run = { hops, decision: stage === 'policy-permit' ? 'PERMIT' : 'DENY', stage: stage.replace('-permit', '').replace('-deny', ''), reason: 'r', tool: 'get_itinerary', tier: 'Standard' };
  const mapped = hopsOf(run, { mode: 'mock' });
  const bad = mapped.map(h => validateHop(h, catalog, { tokens: 'raw' })).filter(p => p.length);
  console.log(stage, '->', mapped.length, 'hops, verdicts:', mapped.map(h => `${h.n}:${h.verdict}`).join(' '), bad.length ? 'INVALID' : 'valid');
}
