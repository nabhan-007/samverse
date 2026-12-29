import { describe, expect, it } from "vitest";
import { nameError } from "./validation";

describe("nameError", () => {
  it("accepts letters, spaces and Unicode letters", () => {
    expect(nameError("Nabhan Ali")).toBe("");
    expect(nameError("José")).toBe("");
  });

  it("explains digits and symbols separately", () => {
    expect(nameError("Nabhan 2")).toBe("Name cannot contain numbers");
    expect(nameError("Nabhan@")).toBe("Name can contain only letters and spaces");
    expect(nameError("A")).toBe("Name must be at least 3 characters");
  });
});
