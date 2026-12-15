import { describe, expect, it } from "vitest";
import { ORDER_STATUS, statusMeta } from "./orderStatus";

describe("statusMeta", () => {
  it("returns the label for a known status", () => {
    expect(statusMeta("shipped").label).toBe("Shipped");
  });

  it("falls back to placed for an unknown status", () => {
    expect(statusMeta("teleported")).toBe(ORDER_STATUS.placed);
    expect(statusMeta(undefined)).toBe(ORDER_STATUS.placed);
  });

  it("gives every status a label and both colour classes", () => {
    for (const [key, meta] of Object.entries(ORDER_STATUS)) {
      expect(meta.label, key).toBeTruthy();
      expect(meta.cls, key).toBeTruthy();
      expect(meta.dot, key).toBeTruthy();
    }
  });
});
