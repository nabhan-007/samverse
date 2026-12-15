import { describe, expect, it } from "vitest";
import { applicableOffers } from "./offers";

const product = { _id: "p1", category: "c1" };

describe("applicableOffers", () => {
  it("keeps all-store coupons and those scoped to the product or its category", () => {
    const coupons = [
      { code: "ALL", scope: "all" },
      { code: "OTHERPROD", scope: "product", productIds: ["p2"] },
      { code: "PROD", scope: "product", productIds: ["p2", "p1"] },
      { code: "OTHERCAT", scope: "category", categoryIds: ["c2"] },
      { code: "CAT", scope: "category", categoryIds: ["c1"] },
      { code: "NOSCOPE", scope: "product" },
      { code: "UNKNOWN", scope: "cart" },
    ];

    expect(applicableOffers(coupons, product).map((c) => c.code)).toEqual([
      "ALL",
      "PROD",
      "CAT",
    ]);
  });

  it("compares ids as strings", () => {
    const coupons = [
      { code: "PROD", scope: "product", productIds: [123] },
      { code: "CAT", scope: "category", categoryIds: [456] },
    ];

    expect(applicableOffers(coupons, { _id: 123, category: 456 }).map((c) => c.code)).toEqual([
      "PROD",
      "CAT",
    ]);
  });

  it("shows at most the first three matching offers", () => {
    const coupons = ["A", "B", "C", "D"].map((code) => ({ code, scope: "all" }));

    expect(applicableOffers(coupons, product).map((c) => c.code)).toEqual(["A", "B", "C"]);
  });
});
