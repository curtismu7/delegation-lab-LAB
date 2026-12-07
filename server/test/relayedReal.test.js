// Real chat is exercised through POST /api/chat with the Anthropic Messages SDK replaced by
// an in-process constructor. No live model, tenant, key or network call. Prove these tests
// fail by temporarily deleting the Real branch locally, running them, then restoring it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withServer } from './helpers.js';
import { createWorkspaces } from '../src/workspaces.js';
import { createDirectory } from '../src/delegation.js';
import { VERTICALS } from '../src/cast.js';
import { AgentError } from '../src/chatAgent.js';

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
    assert.equal(held.json.run.token.sub, 'demoUser');
    assert.deepEqual(held.json.run.hopsDemo.map((hop) => hop.mock), [false, false, false, false, false, false]);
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

test('Real preserves an AgentError raised by the lab tool', async () => {
  await withServer(async (base) => {
    const labError = await post(base, '/api/chat', { message: 'orchestrate a failing run tool' }, 'real-error');
    assert.equal(labError.status, 409);
    assert.deepEqual(labError.json, { error: 'lab_tool_refused', message: 'The lab refused this tool.' });
  }, { sdk: sdkStub([]), mode: 'real', env: stubEnv,
    runToolOverride: async () => { throw new AgentError(409, 'lab_tool_refused', 'The lab refused this tool.'); } });
});

test('Real preserves a lab-owned status/code error', async () => {
  await withServer(async (base) => {
    const labError = await post(base, '/api/chat', { message: 'orchestrate a failing run tool' }, 'real-error');
    assert.equal(labError.status, 409);
    assert.deepEqual(labError.json, { error: 'lab_tool_refused', message: 'The lab refused this tool.' });
  }, { sdk: sdkStub([]), mode: 'real', env: stubEnv,
    runToolOverride: async () => { throw Object.assign(new Error('The lab refused this tool.'), { status: 409, code: 'lab_tool_refused' }); } });
});

test('Real forwards an unexpected error to the generic JSON handler without its internal message', async () => {
  await withServer(async (base) => {
    const unknown = await post(base, '/api/chat', { message: 'trigger an internal failure' }, 'real-error');
    assert.equal(unknown.status, 500);
    assert.deepEqual(unknown.json, { error: 'internal_error' });
    assert.ok(!JSON.stringify(unknown.json).includes('provider secret internal detail'));
  }, { sdk: sdkStub([]), mode: 'real', env: stubEnv,
    runToolOverride: async () => { throw new Error('provider secret internal detail'); } });
});
