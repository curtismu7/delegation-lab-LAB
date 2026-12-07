import { workspaceFetch } from "./workspace";

// POST /api/chat: one chat turn. Mock: the interpreter runs the flow. Real: the key-optional agent.
export async function chat(payload) {
  const r = await workspaceFetch("/api/chat", { method: "POST", body: JSON.stringify(payload) });
  let body = {};
  try { body = await r.json(); } catch { /* not JSON */ }
  return { ok: r.ok, status: r.status, body };
}

// POST /api/hold/:id: the record owner answers the pending relayed change in this workspace.
export async function answerHold(id, approve, as) {
  const r = await workspaceFetch(`/api/hold/${encodeURIComponent(id)}`, { method: "POST", body: JSON.stringify({ approve, as }) });
  let body = {};
  try { body = await r.json(); } catch { /* not JSON */ }
  return { ok: r.ok, status: r.status, body };
}

export async function getJson(url) {
  const r = await workspaceFetch(url, { method: "GET" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// POST /api/mode: the rule 19 Mock/Real toggle. 409 when Real is not configured.
export async function setMode(source) {
  const r = await workspaceFetch("/api/mode", { method: "POST", body: JSON.stringify({ source }) });
  let body = {};
  try { body = await r.json(); } catch { /* not JSON */ }
  return { ok: r.ok, status: r.status, body };
}

// POST /api/consent: mint the delegated token (UC1). Mock exchange; validation decides.
export async function consent(payload) {
  const r = await workspaceFetch("/api/consent", { method: "POST", body: JSON.stringify(payload) });
  let body = {};
  try { body = await r.json(); } catch { /* not JSON */ }
  return { ok: r.ok, status: r.status, body };
}

// POST /api/tool: one agent tool call with the delegated token. 401 (gateway) and 403 (policy)
// are DATA here, not errors. `vertical` picks the cast the server builds the hops from (host, brand);
// without it the server uses its default pack, so a non-default pack would show the default's gateway host.
export async function runTool(payload, vertical) {
  const url = vertical ? `/api/tool?vertical=${encodeURIComponent(vertical)}` : "/api/tool";
  const r = await workspaceFetch(url, { method: "POST", body: JSON.stringify(payload) });
  let body = {};
  try { body = await r.json(); } catch { /* not JSON */ }
  return { ok: r.ok, status: r.status, body };
}

// The live directory board (UC9A).
export const getDirectory = () => getJson("/api/directory");
export async function flipMembership(payload) {
  const r = await workspaceFetch("/api/directory/flip", { method: "POST", body: JSON.stringify(payload) });
  let body = {};
  try { body = await r.json(); } catch { /* not JSON */ }
  return { ok: r.ok, status: r.status, body };
}

export const resetWorkspace = () => workspaceFetch("/api/reset", { method: "POST", body: "{}" }).then((r) => r.ok);
