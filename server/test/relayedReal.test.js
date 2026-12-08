// Real chat is exercised through POST /api/chat with the Anthropic Messages SDK replaced by
// an in-process constructor. No live model, tenant, key or network call. Prove these tests
// fail by temporarily deleting the Real branch locally, running them, then restoring it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withServer } from './helpers.js';
import { createWorkspaces } from '../src/workspaces.js';
import { createDirectory } from '../src/delegation.js';
import { VERTICALS } from '../src/cast.js';
import { hopsOf } from '../src/hopsOf.js';
import { installNetguard, netguard } from '../src/netguard.js';
import { tokensOf } from '../../web/src/agent-run/tokenChain.js';

function sdkStub(log, { user } = {}) {
  return class StubbedMessagesApi {
    constructor() { this.messages = { create: async (request) => {
      log.push(request);
      const called = request.messages.some((message) => message.role === 'user' && message.content.some((part) => part.type === 'tool_result'));
      if (called) return { content: [{ type: 'text', text: 'The lab held the relayed change; companionUser must confirm it.' }] };
      return { content: [{ type: 'tool_use', id: 'call-relayed', name: 'run_delegation_flow', input: { tool: 'update_meal_request', forUser: 'companionUser', ...(user ? { user } : {}) } }] };
    } } };
  };
}

const stubEnv = { AI_ANTHROPIC_API_KEY: 'sk-stub-not-a-credential' };
const post = async (base, path, body, workspace) => {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', origin: base, 'x-workspace': workspace }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json() };
};

test('AC8/D8: a stubbed Real model creates a hold in this request workspace and cannot approve it', async () => {
  const workspaces = createWorkspaces({ makeDirectory: () => createDirectory({ members: ['demoUser', 'premiumUser', 'companionUser'] }) });
  const log = [];
  await withServer(async (base) => {
    const held = await post(base, '/api/chat', { message: 'Change my companion meal request' }, 'real-a');
    assert.equal(held.status, 200);
    assert.equal(held.json.mode, 'real');
    assert.equal(held.json.steps[0].run.decision, 'HOLD');
    assert.equal(held.json.steps[0].run.hold.owner, 'companionUser');
    assert.equal(held.json.steps[0].args.forUser, 'companionUser');
    assert.equal(log[0].tools[0].input_schema.properties.forUser.type, 'string');
    assert.deepEqual(log[0].tools[0].input_schema.properties.user.enum, ['demoUser', 'premiumUser']);
    assert.ok(!('approve' in log[0].tools[0].input_schema.properties));
    assert.match(log[0].system, /A HOLD means the record's owner must confirm/);
    assert.ok(workspaces.state('real-a').hold);
    assert.equal(workspaces.state('real-b').hold, null);
    const id = workspaces.state('real-a').hold.id;
    const wrongWorkspace = await post(base, `/api/hold/${id}`, { approve: true, as: 'companionUser' }, 'real-b');
    assert.equal(wrongWorkspace.status, 404);
    const answer = await post(base, `/api/hold/${id}`, { approve: true, as: 'companionUser' }, 'real-a');
    assert.equal(answer.json.decision, 'PERMIT');
    assert.equal(answer.json.code, 'owner_confirmed');
    assert.equal(workspaces.state('real-a').hold, null);
  }, { workspaces, sdk: sdkStub(log), mode: 'real', env: stubEnv });
});


test('D8: Real HOLD evidence has hops, token context and a pending hold for the approval card', async () => {
  const workspaces = createWorkspaces({ makeDirectory: () => createDirectory({ members: ['demoUser', 'premiumUser', 'companionUser'] }) });
  const log = [];
  await withServer(async (base) => {
    const held = await post(base, '/api/chat', { message: 'for my companion' }, 'real-evidence');
    assert.equal(held.json.mode, 'real');
    assert.equal(held.json.steps[0].run.decision, 'HOLD');
    assert.equal(held.json.run.decision, 'HOLD');
    assert.equal(log.length, 2, 'the stubbed SDK issued the tool call and reported its result');
    assert.equal(held.json.run.hold.owner, 'companionUser');
    assert.equal(held.json.steps[0].run.token.sub, 'demoUser');
    assert.equal(held.json.run.hopsDemo.at(-2).kind, 'tool-held');
    assert.equal(held.json.run.hopsDemo.at(-2).verdict, 'held');
    assert.equal(held.json.run.hopsDemo.at(-1).kind, 'ciba-authorize');
    assert.equal(hopsOf(held.json.run).find((hop) => hop.kind === 'policy-check' && hop.response.body.startsWith('HOLD')).verdict, 'ok', 'the policy completed; only the tool waits');
    assert.equal(held.json.run.token.sub, 'demoUser');
    assert.deepEqual(held.json.run.hopsDemo.map((hop) => hop.mock), [false, false, false, false, false, false]);
    assert.equal(hopsOf(held.json.run).at(0).request.delegatedToken.payload.sub, 'demoUser', 'Mock exposes decoded claims to the shared token reader');
    const tokens = tokensOf(held.json.run.hopsDemo);
    assert.equal(tokens.length, 1, 'Real Tokens is not silently empty');
    assert.equal(tokens[0].masked, true);
    assert.equal(tokens[0].payload, null);
    assert.equal(tokens[0].raw, null);
  }, { workspaces, sdk: sdkStub(log), mode: 'real', env: stubEnv });
});

test('D8: Real refuses a model-selected owner subject with bad_tool_args and creates no hold', async () => {
  const workspaces = createWorkspaces({ makeDirectory: () => createDirectory({ members: ['demoUser', 'premiumUser', 'companionUser'] }) });
  const log = [];
  await withServer(async (base) => {
    const out = await post(base, '/api/chat', { message: 'Change the companion meal directly' }, 'real-owner-spoof');
    assert.equal(out.status, 200);
    assert.equal(out.json.mode, 'real');
    assert.equal(out.json.steps[0].args.user, 'companionUser');
    assert.equal(out.json.steps[0].labError, 'bad_tool_args');
    assert.equal(out.json.steps[0].run, undefined);
    assert.equal(workspaces.state('real-owner-spoof').hold, null);
    assert.deepEqual(workspaces.state('real-owner-spoof').directory.groupsOf('companionUser'), ['privileged']);
  }, { workspaces, sdk: sdkStub(log, { user: 'companionUser' }), mode: 'real', env: stubEnv });
});

test('D8: Real allowed/refused evidence redacts token material and Reset denies/clears a Real hold', async () => {
  const guard = installNetguard();
  const before = guard.attempts.length;
  const log = [];
  const results = [
    { decision: 'PERMIT', stage: 'policy', reason: 'permits', code: null, tool: 'get_itinerary' },
    { decision: 'DENY', stage: 'gateway', reason: 'Unauthorized delegation actor', code: 'unauthorized_actor', tool: 'get_itinerary' },
    { decision: 'HOLD', stage: 'policy', reason: 'companionUser must confirm on their own device (simulated).', code: 'owner_confirmation_required', tool: 'update_meal_request' },
  ];
  const sdk = class {
    messages = { create: async (request) => {
      log.push(request);
      const called = request.messages.some((message) => message.role === 'user' && message.content.some((part) => part.type === 'tool_result'));
      if (called) return { content: [{ type: 'text', text: 'The lab decision and its evidence are shown.' }] };
      const result = results[Math.min(results.length - 1, Math.floor((log.length - 1) / 2))];
      const input = { tool: result.tool, ...(result.decision === 'HOLD' ? { forUser: 'companionUser' } : {}), ...(result.stage === 'gateway' ? { rogueActor: true } : {}) };
      return { content: [{ type: 'tool_use', id: `call-${log.length}`, name: 'run_delegation_flow', input }] };
    } };
  };
  await withServer(async (base) => {
    for (const [index, expected] of results.entries()) {
      const response = await post(base, '/api/chat', { message: `Stubbed outcome ${index}` }, `real-outcome-${index}`);
      assert.equal(response.status, 200, JSON.stringify(response.json));
      assert.equal(response.json.run.decision, expected.decision);
      assert.equal(response.json.run.stage, expected.stage);
      assert.equal(response.json.run.hopsDemo.every((hop) => hop.mock === false), true);
      const evidence = JSON.stringify(response.json.run.hopsDemo);
      assert.doesNotMatch(evidence, /"iss":"delegation-lab \(mock\)"/);
      assert.doesNotMatch(evidence, /"sub":"demoUser"/);
      assert.doesNotMatch(evidence, /AI_ANTHROPIC_API_KEY|sk-stub-not-a-credential/);
      assert.equal(response.json.run.hopsDemo[0].request.headers.authorization, 'Bearer [redacted-jwt]');
      assert.match(response.json.run.hopsDemo[0].request.body, expected.stage === 'gateway' ? /Bearer <delegated:/ : /sub=demoUser, act=/, 'the public mock delegation explanation stays readable');
      const tokens = tokensOf(response.json.run.hopsDemo);
      if (expected.stage === 'gateway') {
        assert.deepEqual(tokens, [], 'gateway refusal without token context cannot invent a token');
      } else {
        assert.equal(tokens.length, 1, `${expected.decision} Tokens has one masked carrier`);
        assert.equal(tokens[0].masked, true);
        assert.equal(tokens[0].payload, null);
      }
      for (const view of ['sequence', 'movie-reel', 'topology', 'tokens', 'flow']) {
        assert.ok(response.json.run.hopsDemo.every((hop) => hop.request && hop.response && hop.traceparent), `${view} has complete redacted hop data`);
      }
    }
    const holdResponse = await post(base, '/api/chat', { message: 'A new relayed change' }, 'real-reset');
    assert.equal(holdResponse.status, 200, JSON.stringify(holdResponse.json));
    const hold = holdResponse.json;
    assert.equal(hold.run.decision, 'HOLD');
    const reset = await post(base, '/api/reset', {}, 'real-reset');
    assert.equal(reset.status, 200);
    assert.equal((await (await fetch(`${base}/api/hold`, { headers: { 'x-workspace': 'real-reset' } })).json()).hold, null);
    const runs = await (await fetch(`${base}/api/runs`, { headers: { 'x-workspace': 'real-reset' } })).json();
    assert.equal(runs.runs.at(-1).code, 'reset_while_held');
    assert.equal(log.filter((request) => JSON.stringify(request).includes('sk-stub-not-a-credential')).length, 0);
  }, { sdk, mode: 'real', env: stubEnv });
  assert.deepEqual(guard.attempts.slice(before), [], 'all SDK and API activity remained in-process/loopback');
});

test('D8: Real denies an upstream other than api.anthropic.com and releases its only grant on failure', async () => {
  const guard = installNetguard();
  const before = guard.attempts.length;
  const sdk = class {
    messages = { create: async () => {
      await assert.rejects(fetch('https://restricted.invalid/chat'), /network blocked: restricted\.invalid/);
      throw new Error('stubbed upstream unavailable');
    } };
  };
  await withServer(async (base) => {
    const failed = await post(base, '/api/chat', { message: 'Use a restricted upstream' }, 'real-restricted');
    assert.equal(failed.status, 502);
    assert.equal(failed.json.error, 'agent_model_error');
    assert.equal(failed.json.run, undefined);
    assert.equal(failed.json.hopsDemo, undefined);
    // The invalid URL is restricted when outside a Real call too: the grace was released in finally.
    await assert.rejects(fetch('https://api.anthropic.com/v1/messages'), /network blocked: api\.anthropic\.com/);
  }, { sdk, mode: 'real', env: stubEnv });
  assert.deepEqual(guard.attempts.slice(before), ['fetch:restricted.invalid', 'fetch:api.anthropic.com']);
});

test('Real reports the actual lab tool AgentError in its step when a second hold is pending', async () => {
  const workspaces = createWorkspaces({ makeDirectory: () => createDirectory({ members: ['demoUser', 'premiumUser', 'companionUser'] }) });
  await withServer(async (base) => {
    const first = await post(base, '/api/chat', { message: 'Change my companion meal' }, 'real-lab-error');
    assert.equal(first.json.steps[0].run.decision, 'HOLD');
    const second = await post(base, '/api/chat', { message: 'Change the companion meal again' }, 'real-lab-error');
    assert.equal(second.status, 200);
    assert.equal(second.json.steps[0].labError, 'hold_pending');
    assert.equal(second.json.steps[0].run, undefined);
    assert.equal(second.json.run, undefined, 'the error-only turn does not replay stale run evidence');
    assert.equal(workspaces.state('real-lab-error').hold.id, first.json.steps[0].run.hold.id);
  }, { workspaces, sdk: sdkStub([]), mode: 'real', env: stubEnv });
});
