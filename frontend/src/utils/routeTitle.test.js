import { describe, expect, it } from "vitest";
import routeTitle from "./routeTitle";

describe("routeTitle", () => {
  it("names storefront pages", () => {
    expect(routeTitle("/")).toBe("Samverse");
    expect(routeTitle("/products")).toBe("Products | Samverse");
    expect(routeTitle("/cart")).toBe("Your cart | Samverse");
    expect(routeTitle("/profile/edit")).toBe("Edit profile | Samverse");
    expect(routeTitle("/profile/edit/")).toBe("Edit profile | Samverse");
  });

  it("names dynamic storefront routes", () => {
    expect(routeTitle("/products/p1")).toBe("Product | Samverse");
    expect(routeTitle("/orders/SV-1234")).toBe("Order details | Samverse");
    expect(routeTitle("/order-success/SV-1234")).toBe("Order confirmed | Samverse");
  });

  it("names admin pages, including new vs existing products", () => {
    expect(routeTitle("/admin/dashboard")).toBe("Dashboard | Samverse Admin");
    expect(routeTitle("/admin/reports")).toBe("Reports | Samverse Admin");
    expect(routeTitle("/admin/users")).toBe("Users | Samverse Admin");
    expect(routeTitle("/admin/users/u1")).toBe("User details | Samverse Admin");
    expect(routeTitle("/admin/products/new")).toBe("New product | Samverse Admin");
    expect(routeTitle("/admin/products/p1")).toBe("Edit product | Samverse Admin");
    expect(routeTitle("/admin/orders/SV-1234")).toBe("Order details | Samverse Admin");
  });

  it("falls back to Samverse for unknown paths", () => {
    expect(routeTitle("/not-a-route")).toBe("Samverse");
    expect(routeTitle("")).toBe("Samverse");
    expect(routeTitle(undefined)).toBe("Samverse");
  });
});
