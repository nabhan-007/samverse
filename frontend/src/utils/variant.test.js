import { describe, expect, it } from "vitest";
import { colourSwatch } from "./variant";

describe("colourSwatch", () => {
  it("returns the hex when the option has one", () => {
    expect(colourSwatch({ attributes: { colourHex: "#1A2B3C" } })).toBe("#1a2b3c");
  });

  it("returns an empty string when the option has none", () => {
    expect(colourSwatch({ attributes: { colourHex: "" } })).toBe("");
    expect(colourSwatch({ attributes: {} })).toBe("");
    expect(colourSwatch({})).toBe("");
    expect(colourSwatch(null)).toBe("");
  });

  it("ignores a value that is not a full hex", () => {
    expect(colourSwatch({ attributes: { colourHex: "red" } })).toBe("");
    expect(colourSwatch({ attributes: { colourHex: "#12345" } })).toBe("");
  });
});
