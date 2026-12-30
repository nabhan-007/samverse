import { describe, expect, it } from "vitest";
import {
  formatLocalPhone,
  formatPhone,
  isPhone,
  localPhone,
  parsePhoneInput,
} from "./phone";

describe("isPhone", () => {
  it("accepts Indian mobile numbers with or without the country code", () => {
    expect(isPhone("9876543210")).toBe(true);
    expect(isPhone("98765 43210")).toBe(true);
    expect(isPhone("98765-43210")).toBe(true);
    expect(isPhone("919876543210")).toBe(true);
    expect(isPhone("+91 98765 43210")).toBe(true);
  });

  it("rejects invalid numbers", () => {
    expect(isPhone("5123456789")).toBe(false);
    expect(isPhone("12345")).toBe(false);
    expect(isPhone("")).toBe(false);
    expect(isPhone("+1 4155552671")).toBe(false);
  });
});

describe("localPhone", () => {
  it("strips country code and leading zero", () => {
    expect(localPhone("+91 98765 43210")).toBe("9876543210");
    expect(localPhone("919876543210")).toBe("9876543210");
    expect(localPhone("09876543210")).toBe("9876543210");
    expect(localPhone("9876543210")).toBe("9876543210");
  });
});

describe("formatLocalPhone", () => {
  it("formats as the user types", () => {
    expect(formatLocalPhone("987")).toBe("987");
    expect(formatLocalPhone("98765")).toBe("98765");
    expect(formatLocalPhone("987654")).toBe("98765 4");
    expect(formatLocalPhone("9876543210")).toBe("98765 43210");
    expect(formatLocalPhone("987654321099")).toBe("98765 43210");
  });
});

describe("formatPhone", () => {
  it("prints a full Indian number", () => {
    expect(formatPhone("9876543210")).toBe("+91 98765 43210");
    expect(formatPhone("+919876543210")).toBe("+91 98765 43210");
    expect(formatPhone("12345")).toBe("12345");
  });
});

describe("parsePhoneInput", () => {
  it("keeps up to ten local digits", () => {
    expect(parsePhoneInput("9876543210")).toEqual({ digits: "9876543210", foreign: false });
    expect(parsePhoneInput("987654321099")).toEqual({ digits: "9876543210", foreign: false });
  });

  it("normalizes pasted +91, 0091, 91 and leading zero", () => {
    expect(parsePhoneInput("+91 98765 43210")).toEqual({ digits: "9876543210", foreign: false });
    expect(parsePhoneInput("0091 98765 43210")).toEqual({ digits: "9876543210", foreign: false });
    expect(parsePhoneInput("919876543210")).toEqual({ digits: "9876543210", foreign: false });
    expect(parsePhoneInput("09876543210")).toEqual({ digits: "9876543210", foreign: false });
  });

  it("flags a foreign country code and drops its digits", () => {
    expect(parsePhoneInput("+1 415 555 2671")).toEqual({ digits: "", foreign: true });
    expect(parsePhoneInput("001 415 555 2671")).toEqual({ digits: "", foreign: true });
  });
});
