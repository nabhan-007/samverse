import { describe, expect, it } from "vitest";
import { pickAddressId, quoteMatches, resolveQuoteCodes } from "./checkout";

const addresses = [
  { _id: "a1", name: "Home" },
  { _id: "a2", name: "Office", isDefault: true },
];

describe("pickAddressId", () => {
  it("keeps the requested address when it is still in the shopper's list", () => {
    expect(pickAddressId(addresses, "a1")).toBe("a1");
  });

  it("falls back to the default when the requested address is missing or unknown", () => {
    expect(pickAddressId(addresses, "gone")).toBe("a2");
    expect(pickAddressId(addresses, null)).toBe("a2");
  });

  it("uses the first address when none is marked default, or empty when there are none", () => {
    expect(pickAddressId([{ _id: "a1" }, { _id: "a2" }], "gone")).toBe("a1");
    expect(pickAddressId([], "a1")).toBe("");
  });
});

describe("resolveQuoteCodes", () => {
  it("drops refused codes, reports why, and keeps accepted codes", () => {
    const result = resolveQuoteCodes(["EID50", "OLD"], {
      rejected: [{ code: "OLD", reason: "This coupon has expired" }],
    });

    expect(result.kept).toEqual(["EID50"]);
    expect(result.reason).toBe("OLD: This coupon has expired");
  });

  it("keeps every code and leaves the notice empty when nothing is rejected", () => {
    const result = resolveQuoteCodes(["EID50"], { rejected: [] });

    expect(result.kept).toEqual(["EID50"]);
    expect(result.reason).toBe("");
  });
});

describe("quoteMatches", () => {
  const quote = { codes: ["EID50"], addressId: "a1", total: 900 };

  it("accepts a quote calculated for the current codes and address", () => {
    expect(quoteMatches(quote, ["EID50"], "a1")).toBe(true);
  });

  it("rejects a quote from another address, other codes, or no quote", () => {
    expect(quoteMatches(quote, ["EID50"], "a2")).toBe(false);
    expect(quoteMatches(quote, ["EID50", "OLD"], "a1")).toBe(false);
    expect(quoteMatches(null, [], "a1")).toBe(false);
  });
});
