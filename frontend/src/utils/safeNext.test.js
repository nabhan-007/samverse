import { describe, expect, it } from "vitest";
import safeNext from "./safeNext";

describe("safeNext", () => {
  it.each([
    ["/orders", "/orders"],
    ["/products?x=1", "/products?x=1"],
    ["//evil.example", "/"],
    ["/\\evil", "/"],
    ["/products\\..\\admin", "/"],
    ["/ADMIN/users", "/"],
    ["/admin", "/"],
    ["/admin?tab=users", "/"],
    ["https://evil.example", "/"],
    [undefined, "/"],
    [null, "/"],
    ["orders", "/"],
  ])("sanitizes %p to %p", (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });
});
