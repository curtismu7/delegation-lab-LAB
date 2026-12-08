import test from 'node:test';
import assert from 'node:assert/strict';
import { hostedFrom, modeFrom, realAvailableFrom } from '../src/config.js';

test('MODE defaults to Real when configured, else Mock; only mock/real accepted', () => {
  assert.equal(modeFrom({}), 'mock');
  assert.equal(modeFrom({ MODE: 'mock' }), 'mock');
  assert.throws(() => modeFrom({ MODE: 'real' }), /not present/, 'Real requested without configuration is refused, never a silent fallback');
  const realEnv = { AI_ANTHROPIC_API_KEY: 'stub-key' };
  assert.equal(modeFrom(realEnv), 'real', 'default follows Real when configured');
  assert.equal(modeFrom({ ...realEnv, MODE: 'mock' }), 'mock');
  assert.equal(modeFrom({ ...realEnv, MODE: 'real' }), 'real');
  for (const MODE of ['live', 'prod', 'Mock', 'x']) assert.throws(() => modeFrom({ ...realEnv, MODE }), /not available/, MODE);
});

test('realAvailableFrom only checks PRESENCE (never the value) of AI_ANTHROPIC_API_KEY', () => {
  assert.equal(realAvailableFrom({}), false);
  assert.equal(realAvailableFrom({ DLB_REAL_URL: 'e' }), false);
  assert.equal(realAvailableFrom({ AI_ANTHROPIC_API_KEY: 'stub-key' }), true);
});

test('hosted is only the exact string 1', () => {
  assert.equal(hostedFrom({}), false);
  assert.equal(hostedFrom({ DLB_HOSTED: '1' }), true);
  for (const v of ['true', '0', 'yes', '']) assert.equal(hostedFrom({ DLB_HOSTED: v }), false, v);
});
