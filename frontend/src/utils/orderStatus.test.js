import { describe, expect, it } from "vitest";
import { ORDER_STATUS, orderNextAction, statusMeta } from "./orderStatus";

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

describe("orderNextAction", () => {
  it("offers Cancel order only while the order is placed", () => {
    expect(orderNextAction({ status: "placed", orderRef: "SV-1", items: [] })).toEqual({
      label: "Cancel order",
      to: "/orders/SV-1",
    });
    expect(orderNextAction({ status: "shipped", orderRef: "SV-1", items: [] })).toBeNull();
    expect(orderNextAction({ status: "out_for_delivery", orderRef: "SV-1", items: [] })).toBeNull();
  });

  it("labels out for delivery distinctly from packed", () => {
    expect(statusMeta("out_for_delivery").label).toBe("Out for delivery");
    expect(ORDER_STATUS.packed).toBeUndefined();
  });

  it("keeps the return action on delivered orders", () => {
    expect(
      orderNextAction({
        status: "delivered",
        orderRef: "SV-2",
        items: [{ status: "active" }],
      }),
    ).toEqual({ label: "Return item", to: "/orders/SV-2" });
    expect(
      orderNextAction({
        status: "delivered",
        orderRef: "SV-2",
        items: [{ status: "returned" }],
      }),
    ).toEqual({ label: "View return", to: "/orders/SV-2" });
  });

  it("does not crash when a delivered order arrives without items", () => {
    expect(orderNextAction({ status: "delivered", orderRef: "SV-4" })).toEqual({
      label: "View return",
      to: "/orders/SV-4",
    });
  });

  it("offers no action for cancelled, returned or unknown statuses", () => {
    for (const status of ["cancelled", "returned", "teleported"]) {
      expect(orderNextAction({ status, orderRef: "SV-3", items: [] })).toBeNull();
    }
  });
});
