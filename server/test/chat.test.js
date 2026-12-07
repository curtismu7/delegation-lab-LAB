// The chat route: the Mock interpreter is fully offline and drives the same consent → gateway →
// policy flow as the page; the Real agent is key-optional (503 without a key) and never leaks the
// key; netguard stays at zero attempts in Mock even when the chat runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withServer } from './helpers.js';
import { AIRLINE } from '../src/brand/airlineBrand.js';

const post = async (base, path, body) => {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json() };
};

test('mock chat: "show my itinerary" consents, calls, and answers PERMIT with the reason', async () => {
  await withServer(async (base) => {
    const chat = await post(base, '/api/chat', { message: 'show my itinerary' });
    assert.equal(chat.status, 200);
    assert.equal(chat.json.mode, 'mock');
    assert.match(chat.json.reply, /^PERMIT — /);
    assert.match(chat.json.reply, /get_itinerary/);
    assert.equal(chat.json.run.decision, 'PERMIT');
    assert.equal(chat.json.run.stage, 'policy');
    assert.equal(chat.json.run.tool, 'get_itinerary');
    assert.equal(chat.json.run.token.act.sub, 'passenger-chat-agent');
  });
});

test('mock chat: the shared loyalty program and the legacy spelling both select the profile tool', async () => {
  await withServer(async (base) => {
    for (const loyalty of [AIRLINE.loyaltyProgram, 'SkyMiles']) {
      const chat = await post(base, '/api/chat', { message: `Pull up my ${loyalty} profile` });
      assert.equal(chat.status, 200);
      assert.equal(chat.json.run.tool, 'get_member_profile', loyalty);
      assert.equal(chat.json.mode, 'mock');
    }
  });
});

test('mock chat: "refund $60000" is DENY at policy with the tier reason (UC21)', async () => {
  await withServer(async (base) => {
    const chat = await post(base, '/api/chat', { message: 'refund $60000' });
    assert.equal(chat.json.run.decision, 'DENY');
    assert.equal(chat.json.run.stage, 'policy');
    assert.match(chat.json.reply, /issue_refund/);
    assert.match(chat.json.reply, /Premium/);
  });
});

test('mock chat: flip then re-run — the ceiling changes with the directory (UC9A live)', async () => {
  await withServer(async (base) => {
    const before = await post(base, '/api/chat', { message: 'refund $60000' });
    assert.equal(before.json.run.decision, 'DENY');
    const flip = await post(base, '/api/chat', { message: 'flip demoUser to premium' });
    assert.match(flip.json.reply, /premiumTier/);
    const after = await post(base, '/api/chat', { message: 'refund $60000' });
    assert.equal(after.json.run.decision, 'DENY'); // still denied: now over the PREMIUM ceiling
    assert.match(after.json.reply, /ceiling of \$50000/);
    const flipOther = await post(base, '/api/chat', { message: 'flip premiumUser to premium' });
    assert.equal(flipOther.json.run.kind, 'flip');
    const ok = await post(base, '/api/chat', { message: 'refund $500 as premiumUser' });
    assert.equal(ok.json.run.decision, 'PERMIT', 'an explicit flip promotes premiumUser: within the ceiling');
  });
});

test('mock chat: the shipped flip-then-refund prompt performs both actions', async () => {
  await withServer(async (base) => {
    const chat = await post(base, '/api/chat', { message: 'Flip demoUser to premium, then refund $60000' });
    assert.equal(chat.json.run.tool, 'issue_refund');
    assert.equal(chat.json.run.amount, 60000);
    assert.equal(chat.json.run.tier, 'Premium');
    assert.equal(chat.json.run.code, 'tier_amount_exceeded', 'the refund ran after promotion; $60000 exceeds the Premium ceiling');
    assert.match(chat.json.reply, /ceiling of \$50000/);
  });
});

test('mock chat: a rogue actor is DENY at the gateway (actor allow-list)', async () => {
  await withServer(async (base) => {
    const chat = await post(base, '/api/chat', { message: 'send it as a rogue agent' });
    assert.equal(chat.json.run.decision, 'DENY');
    assert.equal(chat.json.run.stage, 'gateway');
    assert.match(chat.json.reply, /actor allow-list/);
  });
});

test('mock chat: help lists the cast tools; a fallback read still answers honestly', async () => {
  await withServer(async (base) => {
    const vague = await post(base, '/api/chat', { message: 'do something' });
    assert.equal(vague.status, 200);
    assert.match(vague.json.reply, /PERMIT|DENY/);
    const help = await post(base, '/api/chat', { message: 'help' });
    assert.match(help.json.reply, /get_itinerary/);
    assert.match(help.json.reply, /issue_refund/);
  });
});

test('mock chat is OFFLINE: netguard records zero attempts across turns', async () => {
  const { netguard } = await import('../src/netguard.js');
  await withServer(async (base) => {
    const before = netguard().attempts.length;
    await post(base, '/api/chat', { message: 'show my itinerary' });
    await post(base, '/api/chat', { message: 'refund $60000' });
    await post(base, '/api/chat', { message: 'help' });
    assert.equal(netguard().count, before, 'the Mock chat made zero outbound attempts');
  });
});

test('limits: a 5000-char message is refused 400; an empty one 400', async () => {
  await withServer(async (base) => {
    const big = await post(base, '/api/chat', { message: 'x'.repeat(5000) });
    assert.equal(big.status, 400);
    assert.equal(big.json.error, 'bad_message');
    const empty = await post(base, '/api/chat', { message: '   ' });
    assert.equal(empty.status, 400);
  });
});

test('real mode: meta is honest about the key; the mode gate still answers 409 unconfigured', async () => {
  await withServer(async (base) => {
    const meta = await (await fetch(`${base}/api/chat/meta`)).json();
    assert.equal(meta.agent.configured, false);
    assert.ok(meta.agent.reason.includes('AI_ANTHROPIC_API_KEY'));
    assert.equal(meta.agent.model, null);
    const mode = await post(base, '/api/mode', { source: 'real' });
    assert.equal(mode.status, 409);
    const chat = await post(base, '/api/chat', { message: 'show my itinerary' });
    assert.equal(chat.status, 200); // mode did not change: chat still mock
    assert.equal(chat.json.mode, 'mock');
  });
});

test('real /api/chat catch path keeps internal SDK failures generic', async () => {
  const marker = 'private-SDK-diagnostic-not-for-clients';
  const sdk = class {
    messages = { create: async () => Object.defineProperty({}, 'content', { get() { throw new Error(marker); } }) };
  };
  await withServer(async (base) => {
    const response = await post(base, '/api/chat', { message: 'show my itinerary' });
    assert.equal(response.status, 500);
    assert.deepEqual(response.json, { error: 'internal_error' });
    assert.equal(JSON.stringify(response.json).includes(marker), false);
  }, { env: { AI_ANTHROPIC_API_KEY: 'sk-test-DO-NOT-LEAK' }, sdk, mode: 'real' });
});

test('real with a key: meta reports configured + model, and never the key itself', async () => {
  await withServer(async (base) => {
    const meta = await (await fetch(base + '/api/chat/meta')).json();
    assert.equal(meta.agent.configured, true);
    assert.equal(meta.agent.model, 'claude-sonnet-5-5');
    assert.ok(!JSON.stringify(meta).includes('sk-test'));
  }, { env: { AI_ANTHROPIC_API_KEY: 'sk-test-DO-NOT-LEAK' } });
});

test('AC7: Mock chat shares the workspace hold with the page, for both owner answers', async () => {
  for (const [verb, decision] of [['approves', 'PERMIT'], ['approves.', 'PERMIT'], ['approved', 'PERMIT'], ['declines', 'DENY']]) {
    await withServer(async (base) => {
      const headers = { 'content-type': 'application/json', origin: base, 'x-workspace': 'chat-relayed' };
      const postWs = async (path, body) => {
        const r = await fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) });
        return { status: r.status, json: await r.json() };
      };
      const held = await postWs('/api/chat', { message: "Change my companion's meal request to vegetarian" });
      assert.equal(held.status, 200);
      assert.match(held.json.reply, /HOLD.*companionUser|companionUser.*HOLD/);
      assert.match(held.json.reply, /waiting for companionUser to confirm on their own device \(simulated\)/i);
      assert.equal(held.json.run.decision, 'HOLD');
      const id = held.json.run.hold.id;
      const answered = await postWs('/api/chat', { message: `companionUser ${verb}` });
      assert.equal(answered.json.run.decision, decision);
      assert.equal(answered.json.run.hold.id, id);
      const runs = await (await fetch(base + '/api/runs', { headers: { 'x-workspace': 'chat-relayed' } })).json();
      assert.equal(runs.runs.at(-1).confirmedBy, 'companionUser');

      const again = await postWs('/api/chat', { message: 'update companionUser\'s meal' });
      const pageAnswer = await postWs(`/api/hold/${again.json.run.hold.id}`, { approve: true, as: 'companionUser' });
      assert.equal(pageAnswer.json.decision, 'PERMIT', 'page and chat answer the same workspace hold');
    });
  }
});

test('Mock Reset while held never records owner confirmation', async () => {
  await withServer(async (base) => {
    const headers = { 'content-type': 'application/json', origin: base, 'x-workspace': 'mock-reset-held' };
    const postWs = async (path, body) => {
      const r = await fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) });
      return { status: r.status, json: await r.json() };
    };
    const held = await postWs('/api/chat', { message: "Change my companion's meal request to vegetarian" });
    assert.equal(held.json.run.decision, 'HOLD');
    const reset = await postWs('/api/chat', { message: 'reset' });
    assert.match(reset.json.reply, /DENY reset_while_held/);
    const runs = await (await fetch(`${base}/api/runs`, { headers: { 'x-workspace': 'mock-reset-held' } })).json();
    assert.equal(runs.runs.at(-1).code, 'reset_while_held');
    assert.equal(Object.hasOwn(runs.runs.at(-1), 'confirmedBy'), false);
  });
});

test('chat naming premiumUser does not promote them or change page scenario 5 in that workspace', async () => {
  await withServer(async (base) => {
    const headers = { 'content-type': 'application/json', origin: base, 'x-workspace': 'shared-scenario' };
    const postWs = async (path, body) => {
      const r = await fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) });
      return { status: r.status, json: await r.json() };
    };
    const chat = await postWs('/api/chat', { message: 'look up my member profile as premiumUser' });
    assert.equal(chat.json.run.decision, 'PERMIT');
    const directory = await (await fetch(base + '/api/directory', { headers })).json();
    assert.deepEqual(directory.groups.premiumUser, ['privileged']);

    // PolicyGate scenario 5 seeds its Standard state, then consents and calls issue_refund.
    await postWs('/api/directory/flip', { user: 'premiumUser', inGroup: true, premium: false });
    const consent = await postWs('/api/consent', { user: 'premiumUser', agent: 'demo-agent' });
    const scenario5 = await postWs('/api/tool', { token: consent.json.token, tool: 'issue_refund', amount: 100 });
    assert.equal(scenario5.json.decision, 'DENY');
    assert.equal(scenario5.json.code, 'tier_tool_not_allowed');
    assert.equal(scenario5.json.tier, 'Standard');
  });
});

test('fixed tier hints use the policy decision codes and a sensitive read respects the requester group', async () => {
  await withServer(async (base) => {
    const ceiling = await post(base, '/api/chat', { message: 'show my itinerary for $60000' });
    assert.equal(ceiling.json.run.code, 'tier_amount_exceeded');
    assert.match(ceiling.json.reply, /caps amounts at \$2000/);
    const tool = await post(base, '/api/chat', { message: 'refund $100' });
    assert.equal(tool.json.run.code, 'tier_tool_not_allowed');
    assert.match(tool.json.reply, /premium-only/);
    const flipped = await post(base, '/api/chat', { message: 'flip demoUser to premium' });
    assert.equal(flipped.json.run.kind, 'flip');
    const directory = await (await fetch(base + '/api/directory')).json();
    assert.deepEqual(directory.groups.demoUser.sort(), ['premiumTier', 'privileged']);
  });
});
