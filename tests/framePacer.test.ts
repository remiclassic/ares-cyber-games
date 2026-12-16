import { describe, expect, it } from "vitest";
import { FramePacer } from "../src/ui/framePacer";

describe("render pacing", () => {
  for (const refresh of [60, 90, 120, 144, 240]) {
    it(`keeps the requested rate on a ${refresh} Hz display`, () => {
      for (const fps of [20, 24, 30, 60]) {
        const pace = new FramePacer();
        let count = 0;
        for (let i = 0; i < refresh * 3; i++) {
          if (pace.ready(i * 1000 / refresh, fps)) count++;
        }
        expect(count).toBe(fps * 3);
      }
    });
  }

  it("shows changes immediately and drops missed frames after a stall", () => {
    const pace = new FramePacer();
    expect(pace.ready(1, 24)).toBe(true);
    expect(pace.ready(2, 24)).toBe(false);
    pace.reset();
    expect(pace.ready(3, 24)).toBe(true);
    expect(pace.ready(4, 60)).toBe(true);
    expect(pace.ready(10000, 60)).toBe(true);
    expect(pace.ready(10001, 60)).toBe(false);
  });
});
