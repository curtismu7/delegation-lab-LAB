// The lab's chat pin test (rule 31): every vendored chat-agent file must match the canonical hash.
// A hand-edited copy fails CI. The pin file lists the web files (in web/src/chat-agent/) and the
// server file (server/src/chatAgent.js); run from the lab root.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// The lab root is three levels up from this file (web/src/…), resolved without symlink tricks so
// vitest and node --test agree.
const root = path.resolve(fileURLToPath(import.meta.url), '../../../');
const pin = readFileSync(path.join(root, 'web/src/chat-agent/chat-agent.sha256'), 'utf8')
  .split('\n').filter(Boolean).map((l) => { const [h, ...rest] = l.split(/\s+/); return { hash: h, name: rest.join(' ') }; });

test('the vendored chat-agent files match the canonical pin (rule 31)', () => {
  assert.ok(pin.length >= 4, 'the pin lists the web files and the server file');
  for (const { hash, name } of pin) {
    const p = name === 'chatAgent.js' ? path.join(root, 'server/src', name) : path.join(root, 'web/src/chat-agent', name);
    const actual = createHash('sha256').update(readFileSync(p)).digest('hex');
    assert.equal(actual, hash, `${name} was edited (rule 31: change the canonical, then re-vendor)`);
  }
});
