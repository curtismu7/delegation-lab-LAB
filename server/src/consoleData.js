import { isDeepStrictEqual } from 'node:util';
// Console-data only. The shared coordinator owns ConsoleViews; this lab owns no Console
// component or duplicate run. Prompts and facts come from the same validated hop array that
// drives today's Agent + Evidence details page; the metadata is derived from that same array.
import { fill } from './cast.js';
import { rawStory } from './story.js';
import { parseTraceparent } from './trace.js';
import { validateHop } from './vendor/hopDetail.mjs';
import catalog from './vendor/hop-catalog.json' with { type: 'json' };

// These exact questions are already recognised by the current Mock interpreter. Their
// explanations are the existing scenario lessons, not an invented second What-to-type list.
export const PROMPT_CASES = Object.freeze([
  { id: 'consent-delegation', category: 'Consent & reads', text: 'Show my itinerary' },
  { id: 'tier-promote', category: 'Consent & reads', text: 'Flip premiumUser to premium, then refund $500 as premiumUser' },
  { id: 'live-flip', category: 'Consent & reads', text: 'Flip demoUser to premium then show my member profile' },
  { id: 'actor-allowlist', category: 'Refusals: actor, group & tier', text: 'Send it as a rogue agent' },
  { id: 'group-entitlement', category: 'Refusals: actor, group & tier', text: 'Show my member profile' },
  { id: 'tier-tool', category: 'Refusals: actor, group & tier', text: 'Refund $1500' },
  { id: 'tier-ceiling', category: 'Refusals: actor, group & tier', text: 'Flip demoUser to premium then refund $60000' },
  { id: 'relayed-change', category: 'Owner confirmation', text: "Change my companion's meal request to vegetarian" },
]);

export function consolePrompts(cast) {
  const scenarios = new Map(rawStory().scenarios.map((s) => [s.id, s]));
  return PROMPT_CASES.map(({ id, category, text }) => ({
    id, category, text,
    title: fill(scenarios.get(id).title, cast),
    lesson: fill(scenarios.get(id).lesson, cast),
  }));
}

const record = (value) => value && typeof value === 'object' && !Array.isArray(value);
const CHAIN_FIELDS = Object.freeze(['decision', 'stage', 'code', 'reason', 'tool', 'amount', 'user', 'actor', 'forUser', 'requestedBy', 'confirmedBy', 'hold']);
const nonBlank = (value) => typeof value === 'string' && value.trim().length > 0;
const JSON_LEAF = /^(?:string|number|boolean)$/;

// Only the values that can have come from the lab's JSON claims object are retained;
// undefined, functions, Symbols, BigInts and non-finite numbers are not valid JSON claims.
function jsonClaims(value, seen = new Set()) {
  if (value === null) return true;
  const type = typeof value;
  if (JSON_LEAF.test(type)) return type !== 'number' || Number.isFinite(value);
  if (type !== 'object' || seen.has(value)) return false;
  seen.add(value);
  const entries = Array.isArray(value) ? value.map((item) => [null, item]) : Object.entries(value);
  const valid = entries.every(([key, item]) => (key === null || nonBlank(key)) && jsonClaims(item, seen));
  seen.delete(value);
  return valid;
}

// This lab does not mint a JWS and retains no raw subject/access token. Preserve that
// limitation in the one token record; never claim that decoding equals verification.
// These seven fields are the delegated-claims shape minted by this lab, not a substitute iss/iat.
function retainedToken(run) {
  const token = record(run?.token) ? run.token : null;
  if (!token || !nonBlank(token.sub) || !nonBlank(token.iss) || !record(token.act) || !nonBlank(token.act.sub)
    || !Number.isFinite(token.iat) || !Number.isFinite(token.exp) || token.iat > token.exp
    || !nonBlank(token.scope) || !nonBlank(token.aud) || !jsonClaims(token)) return null;
  return Object.fromEntries(['iss', 'sub', 'act', 'aud', 'scope', 'iat', 'exp'].map((key) => [key, token[key]]));
}

export function consoleTokens(run) {
  const claims = retainedToken(run);
  if (!claims) return [];
  return [{ id: 'delegated-access', role: 'Lab-minted delegated token (claims, not a raw JWT)',
    raw: null, header: null, claims,
    exchange: claims,
    availability: run.token.availability || 'This lab retains only the delegated claims object used by its gateway/policy simulation. No raw subject or access token was recorded; claims are not signature verification.',
    ids: { subject: claims.sub, actor: claims.act.sub } }];
}

export function consoleData(run, { cast, mode } = {}) {
  const retained = Array.isArray(run?.hopsDemo) ? run.hopsDemo : [];
  const trace = retained.length > 0 && retained.every(record) && hopsHaveOneTrace(retained) ? parseTraceparent(retained[0].traceparent) : null;
  const valid = retained.length > 0 && trace !== null && retained.every((hop) => validateHop(hop, catalog, { tokens: mode === 'mock' ? 'raw' : 'redact' }).length === 0);
  const claims = valid ? retainedToken(run) : null;
  const carrier = claims ? retained.find((hop) => hop.kind === 'tool-call' && hop.from === 'agent' && hop.to === 'gateway' && isDeepStrictEqual(hop.request?.claims, claims)) : null;
  // tokensOf reads the hops directly, so a claims-only tokens array is not a sufficient guard.
  // Do not silently repair an invalid claim object: reject the Console projection instead. The
  // source run remains untouched for Details; ordinary runs return the exact same hop objects.
  const unbackedClaims = valid && retained.some((hop) => [hop.request?.claims, hop.response?.claims]
    .filter((value) => value !== undefined).some((value) => !claims || !isDeepStrictEqual(value, claims)));
  const usable = valid && !unbackedClaims;
  // ConsoleViews consumes tokens from the existing carrier hop, not a synthesized exchange hop.
  // hopsOf retained the claims on that tool call; no raw/header or consent event is manufactured.
  const hops = usable ? retained : [];
  const tokens = usable && carrier ? consoleTokens(run) : [];
  const chain = { ...Object.fromEntries(CHAIN_FIELDS.filter((key) => run?.[key] !== undefined).map((key) => [key, run[key]])),
    issuer: tokens.length ? claims.iss : null, attended: run?.hold?.owner || null };
  return {
    prompts: consolePrompts(cast),
    hops,
    trace: usable ? { traceId: trace.traceId, traceparent: retained[0].traceparent, source: 'this run' } : null,
    tokens,
    chain,
    mode: mode === 'real' ? 'real' : 'mock',
  };
}

function hopsHaveOneTrace(hops) {
  const parsed = hops.map((hop) => parseTraceparent(hop.traceparent));
  return parsed.every(Boolean) && parsed.every((trace) => trace.traceId === parsed[0].traceId);
}
