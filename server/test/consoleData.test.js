import test from 'node:test';
import assert from 'node:assert/strict';
import { withServer } from './helpers.js';
import { VERTICALS } from '../src/cast.js';
import { consoleData, consolePrompts, consoleTokens } from '../src/consoleData.js';
import { createDirectory, mintDelegatedToken } from '../src/delegation.js';
import { createWorkspaces } from '../src/workspaces.js';
import { hopsOf } from '../src/hopsOf.js';
import { buildHops, newTrace } from '../src/trace.js';
// The unpublished ConsoleViews token reader is exercised as a separate verification-only
// contract check, never imported across repos by this checked-in suite.
import { validateHop } from '../src/vendor/hopDetail.mjs';
import catalog from '../src/vendor/hop-catalog.json' with { type: 'json' };

const post = async (base, path, body, headers = {}) => {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', origin: base, ...headers }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json() };
};
const stubEnv = { AI_ANTHROPIC_API_KEY: 'sk-stub-not-a-credential' };

// Same SDK replacement boundary as relayedReal.test.js: no DNS, tenant or model network.
function sdkStub(tool = 'get_itinerary', extra = {}) {
  return class StubbedMessages {
    constructor() {
      this.messages = { create: async (req) => {
        const called = req.messages.some((m) => m.role === 'user' && m.content.some((p) => p.type === 'tool_result'));
        return called ? { content: [{ type: 'text', text: 'The lab returned its exact gateway/policy decision and trace.' }] }
          : { content: [{ type: 'tool_use', id: 'stub-console', name: 'run_delegation_flow', input: { tool, user: 'demoUser', ...extra } }] };
      } };
    }
  };
}

test('1/10: three categorised prompt groups, every phrase works without changing the interpreter', async () => {
  const prompts = consolePrompts(VERTICALS.airlines);
  assert.equal(prompts.length, 8);
  assert.deepEqual([...new Set(prompts.map((p) => p.category))], ['Consent & reads', 'Refusals: actor, group & tier', 'Owner confirmation']);
  assert.equal(prompts.find((p) => p.id === 'tier-ceiling').title, 'UC21: a $60000 issue_refund exceeds even the Premium ceiling');
  for (const p of prompts) {
    assert.ok(p.text && p.lesson && !p.title.includes('{{') && !p.lesson.includes('{{'));
    await withServer(async (base) => {
      const chat = await post(base, '/api/chat', { message: p.text });
      assert.equal(chat.status, 200, p.text);
      assert.equal(chat.json.mode, 'mock');
      assert.ok(chat.json.run?.hopsDemo?.length >= 3, p.text);
      const expected = {
        'tier-tool': ['DENY', 'tier_tool_not_allowed'],
        'tier-ceiling': ['DENY', 'tier_amount_exceeded'],
        'actor-allowlist': ['DENY', 'unauthorized_actor'],
      }[p.id] || [p.id === 'relayed-change' ? 'HOLD' : 'PERMIT', p.id === 'relayed-change' ? 'owner_confirmation_required' : null];
      assert.equal(chat.json.run.decision, expected[0], p.text);
      assert.equal(chat.json.run.code, expected[1], p.text);
    });
  }
});

for (const mode of ['mock', 'real']) {
  test(`2/10: ${mode}${mode === 'real' ? ' (SDK stub)' : ''} Console and Details have the same five hops`, async () => {
    await withServer(async (base) => {
      const info = await (await fetch(base + '/api/info')).json();
      assert.equal(info.source, 'mock', 'no live Real run');
      const chat = await post(base, '/api/chat', { message: 'show my itinerary' });
      assert.equal(chat.status, 200, JSON.stringify(chat.json));
      assert.deepEqual(chat.json.console.hops, chat.json.run.hopsDemo);
      assert.equal(chat.json.console.hops.length, 5);
      assert.equal(chat.json.console.mode, mode);
      assert.equal(chat.json.console.trace.traceId, chat.json.run.traceId);
      assert.equal(chat.json.console.trace.traceparent, chat.json.run.hopsDemo[0].traceparent);
      assert.match(chat.json.console.trace.traceparent, /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
    }, mode === 'real' ? { mode, sdk: sdkStub(), env: stubEnv } : {});
  });
}

test('3/10: token data is the same run record, never a fabricated raw JWT or secret', async () => {
  await withServer(async (base) => {
    const chat = await post(base, '/api/chat', { message: 'show my itinerary' });
    const [token] = chat.json.console.tokens;
    assert.equal(chat.json.console.tokens.length, 1);
    assert.deepEqual(token.claims, chat.json.run.token);
    assert.deepEqual(token.exchange, token.claims);
    assert.equal(token.claims.iss, 'delegation-lab (mock)');
    assert.equal(token.claims.scope, 'mcp:tool_call');
    assert.equal(typeof token.claims.iat, 'number');
    assert.deepEqual(chat.json.console.hops[0].request.claims, token.claims);
    assert.equal(chat.json.console.chain.issuer, token.claims.iss);
    assert.equal(chat.json.console.hops[0].kind, 'tool-call', 'retained claims belong to the actual agent→gateway tool carrier');
    assert.equal(token.raw, null);
    assert.equal(token.header, null);
    assert.match(token.availability, /No raw subject or access token/);
    assert.ok(!JSON.stringify(chat.json.console).includes('demo-secret'));
  });
});

test('4/10: Mock gateway refusal names the actual actor denial in the same three-hop record', async () => {
  await withServer(async (base) => {
    const chat = await post(base, '/api/chat', { message: 'send it as a rogue agent' });
    assert.equal(chat.json.run.decision, 'DENY');
    const refused = chat.json.console.hops.find((h) => h.kind === 'tool-refused');
    assert.equal(refused.verdict, 'deny');
    assert.match(refused.response.body, /unauthorized_actor/);
    assert.deepEqual(chat.json.console.hops, chat.json.run.hopsDemo);
    assert.deepEqual(chat.json.console.tokens[0].claims, chat.json.run.token);
    assert.deepEqual(chat.json.console.hops[0].request.claims, chat.json.run.token, 'even a gateway refusal retains the delegated claims it actually evaluated');
  });
});

test('Real gateway refusal retains only the evaluated claims through the shared redaction path', async () => {
  await withServer(async (base) => {
    const chat = await post(base, '/api/chat', { message: 'send it as a rogue agent' });
    assert.equal(chat.status, 200, JSON.stringify(chat.json));
    assert.equal(chat.json.mode, 'real');
    assert.equal(chat.json.run.decision, 'DENY');
    assert.equal(chat.json.run.code, 'unauthorized_actor');
    assert.equal(chat.json.console.hops.length, 3);
    assert.deepEqual(chat.json.console.hops, chat.json.run.hopsDemo);
    assert.deepEqual(chat.json.console.tokens[0].claims, chat.json.run.token);
    assert.deepEqual(chat.json.console.hops[0].request.claims, chat.json.run.token);
    assert.equal(chat.json.console.tokens[0].raw, null);
    assert.equal(chat.json.console.hops[0].mock, false);
  }, { mode: 'real', sdk: sdkStub('get_itinerary', { rogueActor: true }), env: stubEnv });
});

test('5/10: stubbed Real owner hold exposes six-hops and its actual pending decision', async () => {
  const workspaces = createWorkspaces({ makeDirectory: () => createDirectory({ members: ['demoUser', 'premiumUser', 'companionUser'] }) });
  await withServer(async (base) => {
    const chat = await post(base, '/api/chat', { message: 'Change my companion meal' });
    assert.equal(chat.status, 200, JSON.stringify(chat.json));
    assert.equal(chat.json.run.decision, 'HOLD');
    assert.deepEqual(chat.json.console.hops, chat.json.run.hopsDemo);
    assert.equal(chat.json.console.hops.length, 6);
    assert.equal(chat.json.console.hops.find((h) => h.kind === 'tool-held').verdict, 'held');
    assert.equal(chat.json.console.hops.find((h) => h.kind === 'ciba-authorize').verdict, 'held');
    assert.equal(chat.json.console.trace.traceId, chat.json.run.traceId);
    assert.equal(workspaces.state('default').hold.owner, 'companionUser');
  }, { mode: 'real', sdk: sdkStub('update_meal_request', { forUser: 'companionUser' }), workspaces, env: stubEnv });
});

test('6/10: the answered owner run carries its own eight-hop data, not a recast prior run', async () => {
  const workspaces = createWorkspaces({ makeDirectory: () => createDirectory({ members: ['demoUser', 'premiumUser', 'companionUser'] }) });
  await withServer(async (base) => {
    const held = await post(base, '/api/chat', { message: 'Change my companion meal' });
    assert.equal(held.json.console.hops.length, 6);
    const id = workspaces.state('default').hold.id;
    const approved = await post(base, `/api/hold/${id}`, { approve: true, as: 'companionUser' });
    assert.equal(approved.json.decision, 'PERMIT');
    assert.deepEqual(approved.json.console.hops, approved.json.hopsDemo);
    assert.equal(approved.json.console.hops.length, 8);
    assert.equal(approved.json.console.chain.confirmedBy, 'companionUser');
    assert.deepEqual(approved.json.console.tokens[0].claims, approved.json.token);
    assert.equal(approved.json.token.iss, 'delegation-lab (mock)');
    assert.equal(approved.json.token.scope, 'mcp:tool_call');
    assert.equal(typeof approved.json.token.iat, 'number');
    assert.equal(typeof approved.json.token.exp, 'number');
    assert.deepEqual(approved.json.console.hops[0].request.claims, approved.json.token);
    assert.equal(approved.json.console.holds, undefined, 'the original held record has not been substituted');
  }, { mode: 'real', sdk: sdkStub('update_meal_request', { forUser: 'companionUser' }), workspaces, env: stubEnv });
});

test('7/10: absent and wrong-shaped records do not create evidence', () => {
  const empty = consoleData(null, { cast: VERTICALS.airlines, mode: 'mock' });
  assert.deepEqual(empty.hops, []);
  assert.equal(empty.trace, null);
  assert.deepEqual(empty.tokens, []);
  assert.equal(empty.chain.issuer, null);
  const valid = () => ({ hopsDemo: validHops(), token: mintDelegatedToken({ userSub: 'demoUser', agentClientId: 'passenger-chat-agent' }) });
  for (const token of [[], null, {}, { sub: 'u' }, { sub: 'u', act: [] }, { sub: 'u', act: { sub: 'a' } }, { sub: 'u', act: { sub: 'a' }, iss: 'issuer' }]) {
    const data = consoleData({ ...valid(), token }, { cast: VERTICALS.airlines });
    assert.deepEqual(data.tokens, [], JSON.stringify(token));
    assert.equal(data.chain.issuer, null);
    assert.equal(data.hops.some((hop) => hop.request?.claims || hop.response?.claims), false);
  }
  for (const badClaims of [
    { iat: 'unknown' }, { iat: Infinity }, { iat: null }, { exp: {} }, { exp: Infinity }, { exp: null },
    { iat: 200, exp: 100 }, { scope: null }, { scope: ['mcp:tool_call'] }, { scope: '  ' },
    { aud: null }, { aud: {} }, { aud: ['gateway-api', null] }, { aud: '' },
  ]) {
    const token = { ...valid().token, ...badClaims };
    const hopsDemo = valid().hopsDemo;
    hopsDemo[0] = { ...hopsDemo[0], request: { ...hopsDemo[0].request, claims: token } };
    const data = consoleData({ hopsDemo, token }, { cast: VERTICALS.airlines });
    assert.deepEqual(data.hops, [], JSON.stringify(badClaims), 'the Console projection rejects malformed carrier claims rather than repair them');
    assert.deepEqual(data.tokens, [], JSON.stringify(badClaims));
    assert.equal(data.trace, null);
    assert.equal(data.chain.issuer, null);
  }
  for (const badClaims of [{ sub: 'someone-else' }, { scope: 'mcp:admin' }]) {
    const hopsDemo = valid().hopsDemo;
    hopsDemo[0].request.claims = { ...hopsDemo[0].request.claims, ...badClaims };
    const data = consoleData({ ...valid(), hopsDemo }, { cast: VERTICALS.airlines });
    assert.deepEqual(data.hops, [], 'carrier claims that disagree with the run token are not evidence');
    assert.deepEqual(data.tokens, []);
    assert.equal(data.trace, null);
  }
  const untrustedClaim = { iss: 'other-issuer', sub: 'u', act: { sub: 'a' }, aud: 'gateway-api', scope: 'mcp:tool_call', iat: 1, exp: 2 };
  const claimedWithoutRunToken = valid().hopsDemo;
  claimedWithoutRunToken[0].request.claims = untrustedClaim;
  assert.deepEqual(consoleData({ hopsDemo: claimedWithoutRunToken, token: null }, { cast: VERTICALS.airlines }).hops, []);
  const redacted = consoleTokens({ ...valid(), token: { ...valid().token, availability: 'redacted by the lab' } });
  assert.equal(redacted[0].availability, 'redacted by the lab');
});

test('8/10: trace attribution comes only from validated hops in this run', () => {
  const token = mintDelegatedToken({ userSub: 'demoUser', agentClientId: 'passenger-chat-agent', now: () => 0 });
  const traceparent = `00-${'a'.repeat(32)}-${'b'.repeat(16)}-01`;
  const seed = validHops()[0];
  const first = { ...seed, traceparent, request: { ...seed.request, claims: token } };
  const out = consoleData({ hopsDemo: [first], token }, { cast: VERTICALS.airlines });
  assert.equal(out.trace.traceId, 'a'.repeat(32));
  assert.equal(out.trace.traceparent, traceparent);
  assert.equal(out.tokens[0].claims.act.sub, 'passenger-chat-agent');
  for (const hop of [null, { kind: 'unknown' }, { ...first, n: 0 }, { ...first, spec: null }, { ...first, traceparent: 'garbage' }]) {
    const data = consoleData({ hopsDemo: [hop], token }, { cast: VERTICALS.airlines });
    assert.deepEqual(data.hops, [], JSON.stringify(hop));
    assert.equal(data.trace, null);
  }
  const conflicting = validHops();
  conflicting[1].traceparent = `00-${'c'.repeat(32)}-${'d'.repeat(16)}-01`;
  assert.deepEqual(consoleData({ hopsDemo: conflicting, token }, { cast: VERTICALS.airlines }).hops, []);
  for (const traceId of ['garbage', 'c'.repeat(32)]) {
    const data = consoleData({ hopsDemo: validHops(), traceId, token }, { cast: VERTICALS.airlines });
    assert.notEqual(data.trace.traceId, traceId, 'only the hop-owned traceparent supplies trace evidence');
  }
});

test('9/10: mode honesty does not imply a live gateway or provider', async () => {
  await withServer(async (base) => {
    const chat = await post(base, '/api/chat', { message: 'show my itinerary' });
    assert.equal(chat.json.console.mode, 'real');
    assert.ok(chat.json.console.hops.every((h) => h.mock === false));
    assert.equal(chat.json.console.provider, undefined, 'no fabricated external model/provider observation');
    assert.equal(chat.json.console.observations, undefined);
    assert.equal(chat.json.console.chain.issuer, 'delegation-lab (mock)');
  }, { mode: 'real', sdk: sdkStub(), env: stubEnv });
});

test('10/10: no invented token-exchange or consent hop is added merely to enrich Console', () => {
  for (const hops of [null, []]) {
    const data = consoleData({ hops: [{ label: 'legacy record' }], hopsDemo: hops, token: mintDelegatedToken({ userSub: 'u', agentClientId: 'a' }) }, { cast: VERTICALS.airlines });
    assert.deepEqual(data.hops, []);
    assert.deepEqual(data.tokens, [], 'no carrier hop means no active token is claimed');
    assert.equal(data.hops.some((h) => h.kind === 'consent'), false);
    assert.equal(data.hops.some((h) => h.kind === 'token-exchange'), false);
  }
});

test('11/11: the original owner-hold API retains the claims needed by its Console answer', async () => {
  await withServer(async (base) => {
    const consent = await post(base, '/api/consent', { user: 'demoUser' });
    const held = await post(base, '/api/tool', { token: consent.json.token, tool: 'update_meal_request', forUser: 'companionUser' });
    assert.equal(held.status, 202, JSON.stringify(held.json));
    const approved = await post(base, `/api/hold/${held.json.hold.id}`, { approve: true, as: 'companionUser' });
    assert.equal(approved.json.decision, 'PERMIT');
    assert.deepEqual(approved.json.token, consent.json.token);
    assert.deepEqual(approved.json.hopsDemo[0].request.claims, approved.json.token, 'the only token fixture is the retained carrier request claims');
    assert.deepEqual(approved.json.console.hops, approved.json.hopsDemo);
    assert.equal(approved.json.hopsDemo[0].request.claims.iss, 'delegation-lab (mock)');
  });
});

const validHops = () => hopsOf({
  hops: buildHops({ trace: newTrace(null), cast: VERTICALS.airlines, stage: 'policy-permit', reason: 'permitted', tool: 'get_itinerary', user: 'demoUser', act: { sub: 'passenger-chat-agent' }, groups: ['privileged'] }),
  decision: 'PERMIT', reason: 'permitted', tool: 'get_itinerary',
});
