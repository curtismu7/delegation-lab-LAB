// The vendored diagram kit (web/src/diagram-kit) must stay byte for byte what diagram-kit.sha256 pins, and the pin names the
// AI-DEMO-Standalone commit it came from. To update: copy shared/diagram-kit from AI-DEMO-Standalone main again, then re-pin.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "diagram-kit");

describe("vendored diagram-kit", () => {
  const verify = (pinFile, dirName, expectFiles) => {
    const base = dirName ? path.join(dir, dirName) : dir;
    const text = fs.readFileSync(path.join(base, pinFile), "utf8");
    const pins = text.split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split(/\s+/));
    expect(pins.map(([, f]) => f).sort()).toEqual(expectFiles);
    for (const [h, f] of pins) expect(createHash("sha256").update(fs.readFileSync(path.join(base, f))).digest("hex"), `${dirName || "."}/${f}`).toBe(h);
  };
  it("matches the canonical pins (kit, animation, controls)", () => {
    verify("diagram-kit.sha256", null, ["DiagramKit.jsx", "DiagramKit.test.jsx", "diagram-kit.css", "diagramKit.js", "diagramKit.test.js"]);
    verify("animation.sha256", "animation", ["ArrowAnimation.jsx", "ArrowAnimation.test.js", "arrowPlayer.js", "arrowPlayer.test.js"]);
    verify("controls.sha256", "controls", ["StepperBar.jsx", "StepperBar.test.jsx", "diagram-controls.css", "stepper.js", "stepper.test.js", "useRunStepper.js", "useRunStepper.test.jsx"]);
  });
});
