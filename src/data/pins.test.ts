import { describe, expect, it } from "vitest";
import { clampPinPct, computePinCoords } from "./pins";

describe("pin coordinates", () => {
  it("clamps coordinates within [2, 98]%", () => {
    expect(clampPinPct(-10)).toBe(2);
    expect(clampPinPct(120)).toBe(98);
    expect(clampPinPct(42.34)).toBe(42.3);
    expect(clampPinPct(Number.NaN)).toBe(50);
  });

  it("computes percentage coordinates relative to the media rect", () => {
    const rect = { left: 100, top: 200, width: 400, height: 200 };
    expect(computePinCoords(300, 300, rect)).toEqual({ xPct: 50, yPct: 50 });
    expect(computePinCoords(100, 200, rect)).toEqual({ xPct: 2, yPct: 2 });
    expect(computePinCoords(500, 400, rect)).toEqual({ xPct: 98, yPct: 98 });
  });

  it("falls back to center when rect has zero dimensions", () => {
    expect(computePinCoords(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toEqual({
      xPct: 50,
      yPct: 50,
    });
  });
});
