// Travel cost rule: 45p per mile driving (as 28p/km), both ways.
import { describe, it, expect } from "vitest";
import { estimateTravelCost } from "../../src/lib/finance/travel.js";

describe("estimateTravelCost", () => {
  it("driving: 28p per km, round trip", () => {
    expect(estimateTravelCost(10, "driving")).toBe(5.6);
    expect(estimateTravelCost(0, "driving")).toBe(0);
  });

  it("driving matches 45p per mile to within a penny on a 10 mile commute", () => {
    // 28p/km is 45.06p/mile. 10 miles each way at exactly 45p = £9.00.
    expect(estimateTravelCost(16.0934, "driving")).toBe(9.01);
  });

  it("transit: Google's fare both ways, or null when unknown", () => {
    expect(estimateTravelCost(12, "transit", 3.2)).toBe(6.4);
    expect(estimateTravelCost(12, "transit", null)).toBeNull();
    expect(estimateTravelCost(12, "transit")).toBeNull();
  });

  it("walking is free", () => {
    expect(estimateTravelCost(3, "walking")).toBe(0);
  });

  it("an unknown mode is treated as driving", () => {
    expect(estimateTravelCost(10, undefined)).toBe(5.6);
  });
});
