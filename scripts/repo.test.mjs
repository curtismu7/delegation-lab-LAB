import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AIRLINE, findRetiredNames, RETIRED_AIRLINE_NAMES } from '../server/src/brand/airlineBrand.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('the files the standalone rules ask for are present', () => {
  for (const f of ['README.md', 'CLAUDE.md', 'LICENSE', 'Dockerfile', 'docker-compose.yml', '.github/workflows/ci.yml', 'docs/talk-track.md', 'docs/safety.md', 'docs/shelf-entry.json', 'customer.config.example.json', 'content-pack.json', 'scripts/doctor.mjs', 'scripts/reset.mjs']) {
    assert.ok(fs.existsSync(path.join(root, f)), f);
  }
});

test('the web Docker build stage includes the server brand module before Vite runs', () => {
  const docker = read('Dockerfile');
  const copy = docker.indexOf('COPY server/src/brand server/src/brand');
  const build = docker.indexOf('RUN npm run build -w web');
  assert.ok(copy >= 0 && copy < build, 'Vite can resolve web imports of ../../server/src/brand in a clean Docker build');
  const ignores = read('.dockerignore').split('\n').map((line) => line.trim()).filter(Boolean);
  assert.ok(!ignores.some((line) => line === 'server' || line === 'server/' || line === '**/server' || line === '**/server/'), 'the build-stage brand COPY is not excluded');
});

test('the production entry loads the agent-run layout stylesheet', () => {
  assert.match(read('web/src/main.jsx'), /^import "\.\/agent-run\/agent-run\.css";$/m);
  assert.match(read('web/src/agent-run/agent-run.css'), /^\.work \{[^}]*display: flex;/m);
});

test('the document base keeps relative kit assets inside the lab prefix', () => {
  assert.match(read('web/index.html'), /<base href="\.\/" \/>/);
});

test('the shelf entry is valid and portable: relative composeFile, loopback url, health path', () => {
  const e = JSON.parse(read('docs/shelf-entry.json')).demos[0];
  assert.equal(e.id, 'delegation-lab');
  assert.equal(e.kind, 'Demo');
  assert.equal(e.healthPath, '/api/health');
  assert.match(e.url, /^http:\/\/localhost:76\d\d$/);
  assert.ok(!path.isAbsolute(e.composeFile), 'composeFile must be relative or a placeholder');
  assert.ok(!/\/Users\//.test(JSON.stringify(e)), 'no absolute home path');
});

test('customer.config.json is git-ignored, and its example only sets the four cast values', () => {
  assert.match(read('.gitignore'), /^customer\.config\.json$/m);
  assert.deepEqual(Object.keys(JSON.parse(read('customer.config.example.json')).cast).sort(), ['agentId', 'brand', 'clientId', 'host']);
});

test('generated files and any built web assets carry the shared airline and no retired name', () => {
  assert.ok(read('docs/talk-track.md').includes(AIRLINE.name));
  for (const file of ['docs/talk-track.md', 'content-pack.json']) assert.deepEqual(findRetiredNames(read(file)), [], file);
  const dist = path.join(root, 'web', 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) return;
  const files = [path.join(dist, 'index.html')];
  for (const name of fs.readdirSync(path.join(dist, 'assets'))) if (/\.(js|css)$/.test(name)) files.push(path.join(dist, 'assets', name));
  let sawBrand = false;
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    sawBrand ||= text.includes(AIRLINE.name);
    // The bundle carries the scanner's own serialized lookup table; that data is not rendered brand text.
    const renderedText = text.replaceAll(JSON.stringify(RETIRED_AIRLINE_NAMES), '');
    assert.deepEqual(findRetiredNames(renderedText), [], path.relative(root, file));
  }
  assert.ok(sawBrand, 'the rendered build names the shared airline');
  assert.deepEqual(findRetiredNames(`${AIRLINE.name}; ${RETIRED_AIRLINE_NAMES[0]}`), [RETIRED_AIRLINE_NAMES[0]], 'the build scan is not vacuous');
});

test('no shipped text names a real customer, company or tenant', () => {
  // Vendored catalogs and Story phrase keys name other labs; their pin tests protect the bytes.
  // Scan lab-authored text, not those shared data identifiers.
  const skip = new Set(['node_modules', 'dist', '.git', 'package-lock.json', 'vendor']);
  const sharedStory = path.join(root, 'web', 'src', 'story');
  const hits = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      if (skip.has(name) || dir.startsWith(sharedStory)) continue;
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (!['repo.test.mjs', 'story.test.js', 'content-pack.test.mjs'].some((n) => p.endsWith(n))) {
        const t = fs.readFileSync(p, 'utf8').toLowerCase();
        for (const w of ['united airlines', 'mileageplus', 'datapower', 'optum', 'unitedhealth', 'uhg', 'member benefit', 'personal-agent', 'personal agent']) if (t.includes(w)) hits.push(`${path.relative(root, p)}: ${w}`);
      }
    }
  };
  walk(root);
  assert.deepEqual(hits, []);
});
