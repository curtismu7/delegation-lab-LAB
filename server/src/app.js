// One Express app. /api = health, the gated tool call (delegated token in, decision out), the
// consent exchange, the live directory board (UC9A flips), diagram, info and reset. Server state
// is per workspace id (X-Workspace) so one visitor's Reset never touches another's. Loopback
// Host check and same-origin writes on everything. Serves web/dist when it exists.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { hostCheck, sameOriginWrites } from './safety.js';
import { createHealth } from './health.js';
import { loadCast, verticalFrom, VERTICALS } from './cast.js';
import { hostedFrom, modeFrom, realAvailableFrom } from './config.js';
import { buildStory } from './story.js';
import { DIAGRAM_NAMES, buildDiagram } from './diagramData.js';
import {
  DEFAULT_TIER, LIMITS, REQUIRED_GROUP, PREMIUM_GROUP, TIERS, actChainDepth,
  createDirectory, evaluatePolicy, mintDelegatedToken, validateToken,
} from './delegation.js';
import { buildHops, newTrace } from './trace.js';
import { createWorkspaces, workspaceFrom } from './workspaces.js';
import { mountChat } from './chatRoutes.js';
import { mountShelfRoute } from './shelfLink.js';
import { answerForUser, evaluateForUser } from './ownerHold.js';
import { resetTurn } from './chatMock.js';
import { consoleData } from './consoleData.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIST = process.env.WEB_DIST || path.resolve(HERE, '../../web/dist');
const CONFIG = process.env.CUSTOMER_CONFIG || path.resolve(HERE, '../../customer.config.json');

// The demo agent client id — the only actor the gateway's allow-list trusts (plus workspace flips).
const DEMO_AGENT = 'demo-agent';

export function createApp({
  health = createHealth(), configFile = CONFIG, hosted = false,
  workspaces,
  directory = createDirectory({ members: ['demoUser', 'premiumUser', 'companionUser'] }),
  env = process.env, sdk, mode,
} = {}) {
  const store = workspaces ?? createWorkspaces({ makeDirectory: () => directory.reset() });
  const app = express();
  app.disable('x-powered-by');
  app.use(hostCheck);
  app.use(sameOriginWrites);
  app.use((_req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); next(); });

  const api = express.Router();
  api.use(express.json({ limit: '8kb' }));
  api.use('/health', health.router);
  const castFor = (req) => loadCast(configFile, verticalFrom(req.query.vertical));
  // customer.config.json is read on every request so editing it shows up on reload.
  api.get('/scenarios', (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ ...buildStory(castFor(req), { hosted }), verticals: Object.keys(VERTICALS), hosted }); });
  api.get('/diagram', (req, res) => { res.set('Cache-Control', 'no-store'); res.json(buildDiagram(castFor(req), DIAGRAM_NAMES.includes(req.query.name) ? req.query.name : DIAGRAM_NAMES[0])); });
  // What this build is, for the modal and for verifying a deploy by content (not by a 200).
  api.get('/info', (_req, res) => { res.set('Cache-Control', 'no-store'); res.json({ mode: modeFrom(), source: modeFrom(), simulated: true, hosted, realAvailable: realAvailableFrom(), version: (() => { try { return JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version || null; } catch { return null; } })() }); });
  // Rule 19: the Mock/Real toggle. Exactly { source: "mock"|"real" }; 409 when Real is not configured.
  api.post('/mode', (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body) || !['mock', 'real'].includes(body.source)) {
      return res.status(400).json({ error: 'bad_source', detail: 'body must be exactly { source: "mock" | "real" }' });
    }
    if (body.source === 'real' && !realAvailableFrom()) {
      return res.status(409).json({ error: 'real_not_configured', detail: 'Real mode needs a live policy engine configuration (DLB_REAL_* env, owner-run). Mock keeps working.' });
    }
    return res.json({ source: body.source });
  });

  const withWorkspace = (handler) => (req, res) => {
    const ws = workspaceFrom(req);
    if (!ws) return res.status(400).json({ error: 'bad_workspace' });
    res.set('Cache-Control', 'no-store');
    return handler(ws, req, res);
  };

  // The live directory board (UC9A): every workspace starts from the shared seed; flips are
  // per workspace so one visitor's demo never moves another's board.
  api.get('/directory', withWorkspace((ws, req, res) => {
    const v = store.state(ws);
    const dir = v.directory || directory;
    res.json({ groups: dir.all(), workspace: ws, demoAgent: DEMO_AGENT });
  }));
  api.post('/directory/flip', withWorkspace((ws, req, res) => {
    const body = req.body;
    if (body === null || typeof body !== 'object' || Array.isArray(body)) return res.status(400).json({ error: 'bad_request' });
    if (typeof body.user !== 'string' || !body.user.trim()) return res.status(400).json({ error: 'user_required', detail: 'body.user must be non-empty text' });
    if (typeof body.inGroup !== 'boolean') return res.status(400).json({ error: 'bad_request', detail: 'body.inGroup must be a boolean' });
    if (body.premium !== undefined && typeof body.premium !== 'boolean') return res.status(400).json({ error: 'bad_request', detail: 'body.premium must be a boolean' });
    const v = store.state(ws);
    const dir = v.directory || directory.reset();
    const groups = dir.setMembership(body.user.trim().slice(0, LIMITS.clientId), { inGroup: body.inGroup, premium: !!body.premium });
    v.directory = dir;
    store.record(ws, { tool: 'directory-flip', amount: null, decision: 'FLIPPED', reason: `${body.user.trim()} -> ${groups.join(', ') || '(no groups)'}`, receipt: null, blocked: null });
    return res.json({ user: body.user.trim(), groups, workspace: ws });
  }));

  // Consent exchange (UC1): mint the delegated token. act={agent}; the actor allow-list is
  // enforced by the gateway below, not here — minting always succeeds, validation decides.
  api.post('/consent', withWorkspace((ws, req, res) => {
    const body = req.body || {};
    const user = typeof body.user === 'string' && body.user.trim() ? body.user.trim().slice(0, LIMITS.clientId) : 'demoUser';
    const agent = typeof body.agent === 'string' && body.agent.trim() ? body.agent.trim().slice(0, LIMITS.clientId) : DEMO_AGENT;
    const token = mintDelegatedToken({ userSub: user, agentClientId: agent, now: () => Date.now() });
    const v = store.state(ws);
    store.record(ws, { tool: 'consent-exchange', amount: null, decision: 'MINTED', reason: `delegated token: sub=${token.sub}, act=${token.act.sub}`, receipt: null, blocked: null });
    return res.json({ token, workspace: ws });
  }));

  // The gated tool call: a delegated token + groups in, decision out. Order mirrors the app:
  // gateway chain validation FIRST, then the group gate (UC9), then the tier guard (UC21).
  api.post('/tool', withWorkspace((ws, req, res) => {
    const body = req.body;
    if (body === null || typeof body !== 'object' || Array.isArray(body)) return res.status(400).json({ error: 'bad_request' });
    if (body.token == null) return res.status(400).json({ error: 'token_required', detail: 'body.token (the delegated token) is required — consent first' });
    const tool = typeof body.tool === 'string' && body.tool ? body.tool.slice(0, LIMITS.tools) : castFor(req).castReadTool;
    let amount = null;
    if (body.amount !== undefined && body.amount !== null) {
      if (typeof body.amount === 'string' && body.amount.trim() === '') return res.status(400).json({ error: 'bad_amount', detail: 'amount must be a number' });
      amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000) return res.status(400).json({ error: 'bad_amount', detail: 'amount must be a non-negative number within range' });
    }
    const v = store.state(ws);
    const dir = v.directory || directory;

    // 1. Gateway: validate the delegated token chain.
    const authorizedActors = [DEMO_AGENT];
    const gate = validateToken(body.token, { authorizedActors, upstreamAudiences: ['mcp-weather.internal'], now: () => Date.now() });
    if (!gate.valid) {
      store.record(ws, { tool, amount, decision: 'DENY', reason: gate.reason, receipt: null, blocked: gate.code });
      const trace = newTrace(req.headers.traceparent);
      const hops = buildHops({ trace, cast: castFor(req), stage: 'gateway', code: gate.code, reason: gate.reason, tool, amount, tier: null });
      res.set('traceparent', hops[0].traceparent);
      return res.status(401).json({ decision: 'DENY', stage: 'gateway', code: gate.code, reason: gate.reason, tool, amount, workspace: ws, traceId: trace.traceId, hops });
    }

    // 2. Policy: group gate, then tier, then the record owner. The same helper serves chat.
    let verdict;
    try {
      verdict = evaluateForUser(store, ws, { token: body.token, tool, amount, forUser: body.forUser, cast: castFor(req), traceParent: req.headers.traceparent, mode: modeFrom(env) });
    } catch (error) {
      return res.status(error.status || 500).json({ error: error.code || 'internal_error', detail: error.message });
    }
    res.set('traceparent', verdict.hops[0].traceparent);
    return res.status(verdict.decision === 'HOLD' ? 202 : verdict.decision === 'PERMIT' ? 200 : 403).json({ ...verdict, workspace: ws });
  }));

  // The owner card follows this workspace's actual pending hold, not whichever run is displayed.
  api.get('/hold', withWorkspace((ws, _req, res) => {
    const hold = store.state(ws).hold;
    res.json({ hold: hold ? { id: hold.id, owner: hold.owner, requester: hold.requester } : null, workspace: ws });
  }));

  // The record's owner answers this workspace's one pending hold. No token or actor is trusted here:
  // the validated hold captured both when policy created it.
  api.post('/hold/:id', withWorkspace((ws, req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.approve !== 'boolean') {
      return res.status(400).json({ error: 'bad_approve', detail: 'body.approve must be a boolean' });
    }
    const as = typeof body.as === 'string' ? body.as.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim().slice(0, LIMITS.clientId) : '';
    try {
      const verdict = answerForUser(store, ws, { id: req.params.id, approve: body.approve, as, cast: castFor(req), traceParent: req.headers.traceparent, mode: modeFrom(env) });
      res.set('traceparent', verdict.hops[0].traceparent);
      return res.json({ ...verdict, hold: null, workspace: ws, console: consoleData(verdict, { cast: castFor(req), mode: modeFrom(env) }) });
    } catch (error) {
      return res.status(error.status || 500).json({ error: error.code || 'internal_error', detail: error.message });
    }
  }));

  api.get('/runs', withWorkspace((ws, _req, res) => res.json(store.runs(ws))));
  // Reset/Start over records a pending hold as DENY before clearing this workspace's directory and runs.
  api.post('/reset', withWorkspace((ws, _req, res) => {
    store.state(ws);
    const hold = store.resetWorkspace(ws);
    resetTurn(ws);
    if (hold) store.record(ws, { tool: hold.tool, amount: hold.amount, decision: 'DENY', code: 'reset_while_held', blocked: 'reset_while_held',
      reason: `Start over denied the pending change for ${hold.owner} before clearing the workspace.`, receipt: null,
      holdId: hold.id, requestedBy: hold.requester, forUser: hold.owner });
    res.json({ reset: 'ok', workspace: ws });
  }));


  // The header "Shelf" button: GET /api/shelf. Before the 404 handler and outside the web-build check, so it answers without a build.
  mountShelfRoute(api, { env });
  // The chat agent (rule 31): the presenter drives this lab's flow in words. Before the 404 handler.
  mountChat(api, { getMode: () => mode ?? modeFrom(env), env, workspaces: store, configFile, workspaceFrom, sdk });
  api.use((_req, res) => res.status(404).json({ error: 'not_found' }));
  app.use('/api', api);
  // Errors become short JSON. Express's default handler would send an HTML stack trace with absolute file paths.
  // Express Router 4 skips remaining non-error middleware after next(err), so this handler is shared below too.
  const errorHandler = (err, _req, res, _next) => {
    const status = Number(err?.status || err?.statusCode);
    if (status === 413) return res.status(413).json({ error: 'payload_too_large' });
    if (status >= 400 && status < 500) return res.status(status).json({ error: 'bad_request' });
    return res.status(500).json({ error: 'internal_error' });
  };
  api.use(errorHandler);
  app.use(errorHandler);

  if (fs.existsSync(path.join(WEB_DIST, 'index.html'))) {
    app.use(express.static(WEB_DIST));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(WEB_DIST, 'index.html')));
  }
  return app;
}

export function startHttpServer({ port, host, app = createApp() } = {}) {
  return new Promise((resolve, reject) => {
    const server = app.listen(port, host, () => resolve({ server, url: `http://${host}:${server.address().port}/` }));
    server.once('error', reject);
  });
}
