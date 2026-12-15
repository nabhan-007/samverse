import { describe, expect, it } from "vitest";
import { formatPhone, isPhone, localPhone } from "./phone";

describe("isPhone", () => {
  it("accepts a ten digit Indian mobile number", () => {
    expect(isPhone("9876543210")).toBe(true);
  });

  it("accepts spaces, dashes and the country code", () => {
    expect(isPhone("98765 43210")).toBe(true);
    expect(isPhone("98765-43210")).toBe(true);
    expect(isPhone("919876543210")).toBe(true);
    expect(isPhone("+91 98765 43210")).toBe(true);
  });

  it("rejects numbers that do not start with 6-9", () => {
    expect(isPhone("5123456789")).toBe(false);
    expect(isPhone("12345")).toBe(false);
    expect(isPhone("")).toBe(false);
  });
});

describe("localPhone", () => {
  it("drops the country code", () => {
    expect(localPhone("+91 98765 43210")).toBe("9876543210");
    expect(localPhone("919876543210")).toBe("9876543210");
  });

  it("leaves a local number alone", () => {
    expect(localPhone("9876543210")).toBe("9876543210");
  });
});

describe("formatPhone", () => {
  it("groups a ten digit number with the country code", () => {
    expect(formatPhone("9876543210")).toBe("+91 98765 43210");
    expect(formatPhone("+919876543210")).toBe("+91 98765 43210");
  });

  it("returns the input unchanged when it is not a full number", () => {
    expect(formatPhone("12345")).toBe("12345");
  });
});
