import test from 'node:test';
import assert from 'node:assert/strict';
import { withServer } from './helpers.js';
import { createDirectory, evaluatePolicy, LIMITS } from '../src/delegation.js';
import { createWorkspaces } from '../src/workspaces.js';
import { VERTICALS } from '../src/cast.js';
import { hopsOf } from '../src/hopsOf.js';
import { validateHop } from '../src/vendor/hopDetail.mjs';
import catalog from '../src/vendor/hop-catalog.json' with { type: 'json' };

const directory = createDirectory({ members: ['demoUser', 'companionUser'], premiumMembers: ['premiumUser'] });

test('AC1/D3: owner holds a relayed change, permits their own, and cleans owner input like sub', () => {
  const owner = (forUser) => evaluatePolicy({ token: { sub: 'demoUser' }, groups: ['privileged'], tool: VERTICALS.airlines.castOwnerTool, forUser, directory });
  assert.equal(owner('companionUser').decision, 'HOLD');
  assert.equal(owner('companionUser').code, 'owner_confirmation_required');
  assert.equal(owner('companionUser').owner, 'companionUser');
  assert.equal(owner('demoUser').decision, 'PERMIT');
  assert.equal(owner(undefined).decision, 'PERMIT');
  assert.equal(owner('\u0001companionUser\u007f').owner, 'companionUser');
  assert.equal(owner(`demoUser${'x'.repeat(LIMITS.clientId)}`).code, 'unknown_owner');
  for (const pack of Object.values(VERTICALS)) {
    assert.equal(typeof pack.castOwnerTool, 'string');
    assert.equal(evaluatePolicy({ token: { sub: 'demoUser' }, groups: ['privileged'], tool: pack.castOwnerTool, forUser: 'companionUser', directory }).decision, 'HOLD', `${pack.castOwnerTool} must be an owner-confirmed tool`);
  }
});

test('D3 unhappy paths: unknown owner, group gate first, tier ceiling first', () => {
  const args = { token: { sub: 'demoUser' }, tool: 'update_meal_request', forUser: 'companionUser', directory };
  assert.equal(evaluatePolicy({ ...args, groups: [], forUser: 'demoUser' }).code, 'group_entitlement');
  assert.equal(evaluatePolicy({ ...args, groups: ['privileged'], forUser: 'nobody' }).code, 'unknown_owner');
  const ceiling = evaluatePolicy({ ...args, groups: ['privileged'], amount: 60000 });
  assert.equal(ceiling.code, 'tier_amount_exceeded');
});

const post = async (base, path, body, ws = 'relayed') => {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', origin: base, 'x-workspace': ws }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json() };
};
const consent = (base, ws = 'relayed', user = 'demoUser') => post(base, '/api/consent', { user }, ws);
const relay = async (base, ws = 'relayed', token) => {
  const c = token ? { token } : (await consent(base, ws)).json;
  return post(base, '/api/tool', { token: c.token, tool: VERTICALS.airlines.castOwnerTool, forUser: 'companionUser' }, ws);
};

test('AC2-5: one owner-only hold approves or declines, with attributable runs and valid evidence hops', async () => {
  for (const approve of [true, false]) {
    await withServer(async (base) => {
      const held = await relay(base);
      assert.equal(held.status, 202);
      assert.equal(held.json.decision, 'HOLD');
      assert.equal(held.json.stage, 'policy');
      assert.equal(held.json.hold.owner, 'companionUser');
      assert.equal(held.json.requestedBy, 'demoUser');
      const pending = await (await fetch(`${base}/api/hold`, { headers: { 'x-workspace': 'relayed' } })).json();
      assert.deepEqual(pending, { hold: { ...held.json.hold, requester: 'demoUser' }, workspace: 'relayed' });
      const heldHops = hopsOf(held.json);
      assert.equal(heldHops.length, 6);
      const heldHopsJson = held.json.hopsDemo;
      assert.deepEqual(heldHopsJson.slice(-2).map((h) => h.kind), ['tool-held', 'ciba-authorize']);
      assert.equal(heldHopsJson.find((h) => h.kind === 'tool-held').verdict, 'held');
      assert.equal(heldHopsJson.find((h) => h.kind === 'policy-check' && h.response.body.startsWith('HOLD')).verdict, 'ok', 'the policy completed its HOLD decision; only the tool hop pauses');
      assert.equal(heldHopsJson.findIndex((h) => h.verdict === 'held'), 4, 'all six server hops remain revealable; tool-held is the only pause');
      for (const hop of heldHops) assert.deepEqual(validateHop(hop, catalog), [], hop.kind);

      const notOwner = await post(base, `/api/hold/${held.json.hold.id}`, { approve: true, as: 'demoUser' });
      assert.equal(notOwner.status, 403);
      assert.equal(notOwner.json.error, 'not_owner');
      const answered = await post(base, `/api/hold/${held.json.hold.id}`, { approve, as: 'companionUser' });
      assert.equal(answered.status, 200);
      assert.equal(answered.json.decision, approve ? 'PERMIT' : 'DENY');
      assert.equal(answered.json.code, approve ? 'owner_confirmed' : 'owner_declined');
      assert.equal(answered.json.requestedBy, 'demoUser');
      assert.equal(answered.json.confirmedBy, 'companionUser');
      assert.equal(answered.json.hops.length, held.json.hops.length + 2);
      assert.ok(answered.json.hops.some((h) => h.label.includes('Owner answered')));
      const finalHops = hopsOf(answered.json);
      assert.equal(new Set(answered.json.hops.map((h) => h.traceparent)).size, answered.json.hops.length, 'each hop has its own W3C span');
      for (const hop of answered.json.hops) assert.match(hop.traceparent, /^00-[a-f0-9]{32}-[a-f0-9]{16}-01$/);
      assert.equal(finalHops.find((h) => h.kind === 'ciba-authorize').verdict, 'ok', 'the owner request is answered; only tool-held stays held');
      assert.equal(finalHops.find((h) => h.kind === 'tool-held').verdict, 'held');
      assert.equal(finalHops.find((h) => h.kind === 'ciba-poll').verdict, approve ? 'ok' : 'deny');
      assert.equal(finalHops.at(-1).kind, approve ? 'tool-dispatched' : 'tool-refused');
      for (const hop of finalHops) assert.deepEqual(validateHop(hop, catalog), [], hop.kind);
      const runs = await (await fetch(`${base}/api/runs`, { headers: { 'x-workspace': 'relayed' } })).json();
      assert.equal(runs.runs.at(-1).requestedBy, 'demoUser');
      assert.equal(runs.runs.at(-1).confirmedBy, 'companionUser');
      assert.equal((await post(base, `/api/hold/${held.json.hold.id}`, { approve, as: 'companionUser' })).status, 404);
    });
  }
});

test('D4/D5 unhappy paths: second hold, unknown id, bad approve, wrong workspace', async () => {
  await withServer(async (base) => {
    const held = await relay(base);
    assert.equal((await relay(base)).status, 409);
    assert.equal((await relay(base)).json.error, 'hold_pending');
    assert.equal((await post(base, `/api/hold/${held.json.hold.id}`, { approve: 'yes', as: 'companionUser' })).status, 400);
    assert.equal((await post(base, '/api/hold/made-up', { approve: true, as: 'companionUser' })).json.error, 'no_such_hold');
    assert.equal((await post(base, `/api/hold/${held.json.hold.id}`, { approve: true, as: 'companionUser' }, 'other')).status, 404);
    assert.equal((await post(base, `/api/hold/${held.json.hold.id}`, { approve: true, as: 'companionUser' })).json.decision, 'PERMIT');
  });
});

test('D3 API unhappy paths: rogue, unknown owner and group denial never create a hold', async () => {
  await withServer(async (base) => {
    const rogueConsent = await post(base, '/api/consent', { agent: 'rogue-agent' });
    const rogue = await relay(base, 'relayed', rogueConsent.json.token);
    assert.equal(rogue.status, 401);
    assert.equal(rogue.json.code, 'unauthorized_actor');
    const c = (await consent(base)).json;
    assert.equal((await post(base, '/api/tool', { token: c.token, tool: 'update_meal_request', forUser: 'nobody' })).json.code, 'unknown_owner');
    await post(base, '/api/directory/flip', { user: 'demoUser', inGroup: false });
    assert.equal((await relay(base, 'relayed', c.token)).json.code, 'group_entitlement');
    const ok = await post(base, '/api/hold/anything', { approve: true, as: 'companionUser' });
    assert.equal(ok.status, 404);
  });
});

test('D5 approval revalidates requester policy; a lost group denies instead of permitting', async () => {
  await withServer(async (base) => {
    const held = await relay(base);
    await post(base, '/api/directory/flip', { user: 'demoUser', inGroup: false });
    const answered = await post(base, `/api/hold/${held.json.hold.id}`, { approve: true, as: 'companionUser' });
    assert.equal(answered.json.decision, 'DENY');
    assert.equal(answered.json.ok, false);
    assert.equal(answered.json.code, 'group_entitlement');
    assert.equal(answered.json.confirmedBy, 'companionUser');
    assert.equal(answered.json.groups.includes('privileged'), false);
    const finalHop = answered.json.hopsDemo.at(-1);
    assert.equal(finalHop.kind, 'tool-refused');
    assert.equal(finalHop.verdict, 'deny');
    assert.equal(answered.json.hopsDemo.some((hop) => hop.kind === 'tool-dispatched'), false, 'a denied revalidation never records dispatch');
    assert.deepEqual(answered.json.hopsDemo.slice(-2).map((hop) => hop.verdict), ['deny', 'deny'], 'the owner answer and revalidated result both deny');
    assert.equal((await post(base, `/api/hold/${held.json.hold.id}`, { approve: true, as: 'companionUser' })).status, 404);
    const runs = await (await fetch(`${base}/api/runs`, { headers: { 'x-workspace': 'relayed' } })).json();
    assert.equal(runs.runs.at(-1).code, 'group_entitlement');
  });
});

test('D5 approval keeps the original token expiry and revalidates the lab actor allow-list', async () => {
  const workspaces = createWorkspaces({ makeDirectory: () => createDirectory({ members: ['demoUser', 'premiumUser', 'companionUser'] }) });
  const clock = { at: Date.parse('2026-12-07T12:00:00Z') };
  const originalNow = Date.now;
  Date.now = () => clock.at;
  try {
    await withServer(async (base) => {
      const consent = await post(base, '/api/consent', { user: 'demoUser' });
      const held = await relay(base, 'relayed', consent.json.token);
      assert.equal(held.status, 202);
      clock.at += 601_000;
      const expired = await post(base, `/api/hold/${held.json.hold.id}`, { approve: true, as: 'companionUser' });
      assert.equal(expired.json.decision, 'DENY');
      assert.equal(expired.json.code, 'token_expired');
      assert.equal(expired.json.hopsDemo.some((hop) => hop.kind === 'tool-dispatched'), false);
      assert.equal((await post(base, `/api/hold/${held.json.hold.id}`, { approve: true, as: 'companionUser' })).status, 404);
    }, { workspaces });
  } finally { Date.now = originalNow; }
  await withServer(async (base) => {
    const held = await post(base, '/api/tool', { token: (await consent(base, 'actor-revalidation')).json.token, tool: VERTICALS.airlines.castOwnerTool, forUser: 'companionUser' }, 'actor-revalidation');
    assert.equal(held.status, 202);
    // Simulate state captured before a gateway actor-list tightening, without a production override.
    assert.ok(workspaces.state('actor-revalidation').hold, 'the captured hold belongs to the isolated test workspace');
    workspaces.state('actor-revalidation').hold.actor = 'rogue-other-agent';
    const answered = await post(base, `/api/hold/${held.json.hold.id}`, { approve: true, as: 'companionUser' }, 'actor-revalidation');
    assert.equal(answered.json.decision, 'DENY');
    assert.equal(answered.json.code, 'unauthorized_actor');
    assert.equal(answered.json.hopsDemo.some((hop) => hop.kind === 'tool-dispatched'), false);
    const missingDelegation = { ...(await consent(base, 'missing-act')).json.token, act: null };
    const ordinaryRead = await post(base, '/api/tool', { token: missingDelegation, tool: VERTICALS.airlines.castReadTool }, 'missing-act');
    assert.equal(ordinaryRead.status, 200, 'act:null is not hidden inside an owner-hold request');
    assert.equal(ordinaryRead.json.decision, 'PERMIT');
    assert.equal(ordinaryRead.json.hops.length > 0, true);
    assert.equal(ordinaryRead.json.hopsDemo.length > 0, true);
    const readRuns = await (await fetch(`${base}/api/runs`, { headers: { 'x-workspace': 'missing-act' } })).json();
    assert.equal(readRuns.runs.at(-1).tool, VERTICALS.airlines.castReadTool);
    assert.equal(readRuns.runs.at(-1).decision, 'PERMIT');
    const rejected = await relay(base, 'missing-act', missingDelegation);
    assert.equal(rejected.status, 401);
    assert.equal(rejected.json.error, 'invalid_act');
  }, { workspaces });
});

test('AC6: scenario 8 is HOLD then PERMIT and labels its rule inferred', async () => {
  await withServer(async (base) => {
    const story = await (await fetch(`${base}/api/scenarios`)).json();
    assert.equal(story.scenarios.length, 8);
    assert.equal(story.scenarios[7].id, 'relayed-change');
    assert.equal(story.scenarios[7].expected, 'HOLD');
    assert.equal(story.scenarios[7].then, 'PERMIT');
    assert.ok(story.facts.some((f) => f.id === 'relayed-change' && f.status === 'inferred' && f.source === "this lab's rule; not enforced live in AI-DEMO2"));
  });
});

test('D6: Reset denies a pending hold before clearing it; an empty reset stays empty', async () => {
  await withServer(async (base) => {
    await relay(base);
    const reset = await post(base, '/api/reset', {});
    assert.equal(reset.json.reset, 'ok');
    const runs = await (await fetch(`${base}/api/runs`, { headers: { 'x-workspace': 'relayed' } })).json();
    assert.equal(runs.runs.at(-1).code, 'reset_while_held');
    assert.equal(runs.runs.at(-1).decision, 'DENY');
    assert.equal(Object.hasOwn(runs.runs.at(-1), 'confirmedBy'), false, 'Reset is not owner confirmation');
    assert.equal((await post(base, '/api/hold/made-up', { approve: true, as: 'companionUser' })).status, 404);
    await post(base, '/api/reset', {});
    const empty = await (await fetch(`${base}/api/runs`, { headers: { 'x-workspace': 'other' } })).json();
    assert.deepEqual(empty.runs, []);
  });
});
