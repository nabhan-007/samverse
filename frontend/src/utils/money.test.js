import { describe, expect, it } from "vitest";
import { rupees } from "./money";

describe("rupees", () => {
  it("uses Indian digit grouping", () => {
    expect(rupees(1234567)).toBe("₹12,34,567");
  });

  it("treats a missing or zero amount as zero", () => {
    expect(rupees()).toBe("₹0");
    expect(rupees(null)).toBe("₹0");
    expect(rupees(0)).toBe("₹0");
  });

  it("accepts a numeric string", () => {
    expect(rupees("2500")).toBe("₹2,500");
  });
});
