// Mock is fully offline. Real uses the configured Anthropic Messages API for chat only;
// delegation tokens, the gateway and policy stay in-process simulations.
// POST /api/mode answers 409 when the key is absent.

// Which real configuration exists (never its value — only whether it is present).
export function realAvailableFrom(env = process.env) {
  return Boolean(env.AI_ANTHROPIC_API_KEY);
}

// The launch mode (rule 18). Default: Real if configured, else Mock.
export function modeFrom(env = process.env) {
  if (env.MODE === undefined || env.MODE === '') return realAvailableFrom(env) ? 'real' : 'mock';
  const m = env.MODE;
  if (m !== 'mock' && m !== 'real') throw new Error(`MODE=${String(m).slice(0, 20)} is not available: this app has mock and real modes`);
  if (m === 'real' && !realAvailableFrom(env)) throw new Error('MODE=real requested but AI_ANTHROPIC_API_KEY is not present');
  return m;
}

// DLB_HOSTED=1 marks the SE build: the modal says "Hosted simulation" (and the banner field of /api/scenarios says HOSTED SIMULATION). It changes wording only, never behaviour.
export const hostedFrom = (env = process.env) => env.DLB_HOSTED === '1';
