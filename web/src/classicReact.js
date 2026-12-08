import React from "react";

// The app builds with Vite's classic JSX runtime. Shared kit modules without a local React
// binding expect the same entry-point binding in Vitest.
globalThis.React = React;
if (typeof window !== "undefined") window.React = React;
