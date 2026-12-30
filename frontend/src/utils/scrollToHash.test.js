import { describe, expect, it, vi } from "vitest";
import scrollToHash from "./scrollToHash";

describe("scrollToHash", () => {
  it("ignores empty, missing and malformed hashes without throwing", () => {
    expect(() => scrollToHash("")).not.toThrow();
    expect(() => scrollToHash("#/unknown")).not.toThrow();
    expect(() => scrollToHash("#%E0%A4%A")).not.toThrow();
  });

  it("scrolls to a matching id and decodes percent escapes", () => {
    const el = document.createElement("section");
    el.id = "saved addresses";
    el.scrollIntoView = vi.fn();
    document.body.appendChild(el);

    scrollToHash("#saved%20addresses");

    expect(el.scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth" });
    el.remove();
  });
});
