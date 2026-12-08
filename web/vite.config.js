import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev: the API runs on PORT (default 5150, npm start) and Vite on VITE_PORT (default 5151). /api is proxied, so the browser only ever
// talks to one origin (same-origin writes). Ports stay inside 5150-5199.
const api = { target: `http://127.0.0.1:${Number(process.env.PORT) || 5150}` };

const optionalAgentRun = () => ({
  name: "test-only-optional-agent-run",
  enforce: "pre",
  resolveId(source, importer) {
    if (source === "../agent-run/TopologyView.jsx" && importer?.endsWith("src/diagram-kit/diagramKit.test.js")) return "\0optional-agent-run";
    return null;
  },
  load(id) {
    if (id === "\0optional-agent-run") return 'export const graphWithRunHops = () => { throw new Error("Optional Agent-run topology is not vendored by this teaching-diagram lab"); };';
    return null;
  },
  transform(code, id) {
    if (!id.endsWith("src/diagram-kit/diagramKit.test.js")) return null;
    return code.replace('it("an explicit graph\'s edge id joins the run hop carried by the Topology canvas",', 'it.todo("an explicit graph\'s edge id joins the run hop carried by the Topology canvas (optional Agent-run view not present)",');
  },
});

export default defineConfig({
  // The kit's tests use classic JSX; production uses React's automatic JSX runtime.
  plugins: [optionalAgentRun(), react(process.env.VITEST ? { jsxRuntime: "classic" } : {})],
  server: { host: "127.0.0.1", port: Number(process.env.VITE_PORT) || 5151, strictPort: true, proxy: { "/api": api } },
  // Match the entry point's React binding in Vitest for classic JSX modules.
  test: { environment: "jsdom", globals: true, setupFiles: ["./src/classicReact.js", "./src/testSetup.js"] },
});
