import { describe, expect, it } from "vitest";
import {
  availableStorages,
  chooseColour,
  chooseStorage,
  colourSwatch,
  initialVariant,
  soldOutColour,
  sortStorages,
  storageSize,
  variantColours,
  variantStorages,
} from "./variant";

const variant = (id, { storage = "", colour = "", colourHex = "#123456", stock = 1, price = 100, isDefault = false } = {}) => ({
  _id: id,
  attributes: { storage, colour, colourHex },
  stock,
  price,
  isDefault,
});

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

describe("storage sorting", () => {
  it("parses GB and TB sizes", () => {
    expect(storageSize("128GB")).toBe(128);
    expect(storageSize("1TB")).toBe(1024);
    expect(storageSize("1 TB")).toBe(1024);
    expect(storageSize("")).toBeNull();
    expect(storageSize("Large")).toBeNull();
  });

  it("sorts ascending by size and removes duplicates", () => {
    expect(sortStorages(["1TB", "128GB", "512GB", "256GB", "256GB"])).toEqual([
      "128GB",
      "256GB",
      "512GB",
      "1TB",
    ]);
    expect(sortStorages(["128GB", "1TB", "2TB"])).toEqual(["128GB", "1TB", "2TB"]);
  });

  it("keeps unparseable labels after sized ones in their original order", () => {
    expect(sortStorages(["XL", "256GB", "Small", "128GB"])).toEqual([
      "128GB",
      "256GB",
      "XL",
      "Small",
    ]);
  });

  it("derives sorted unique storages from variants", () => {
    const variants = [
      variant("a", { storage: "1TB" }),
      variant("b", { storage: "256GB" }),
      variant("c", { storage: "" }),
      variant("d", { storage: "128GB" }),
      variant("e", { storage: "256GB" }),
    ];
    expect(variantStorages(variants)).toEqual(["128GB", "256GB", "1TB"]);
  });
});

describe("variantColours", () => {
  it("lists unique non-empty colours in server order", () => {
    const variants = [
      variant("a", { colour: "Titanium Gray" }),
      variant("b", { colour: "Titanium Black" }),
      variant("c", { colour: "Titanium Gray" }),
      variant("d", { colour: "" }),
    ];
    expect(variantColours(variants)).toEqual(["Titanium Gray", "Titanium Black"]);
  });
});

describe("initialVariant", () => {
  it("picks the default variant when it has stock", () => {
    const variants = [
      variant("first", { stock: 5 }),
      variant("default", { stock: 2, isDefault: true }),
    ];
    expect(initialVariant(variants)._id).toBe("default");
  });

  it("falls to the first in-stock variant when the default is sold out", () => {
    const variants = [
      variant("out", { stock: 0, isDefault: true }),
      variant("second-out", { stock: 0 }),
      variant("third", { stock: 4 }),
      variant("fourth", { stock: 2 }),
    ];
    expect(initialVariant(variants)._id).toBe("third");
  });

  it("keeps the default variant when everything is sold out", () => {
    const variants = [variant("first", { stock: 0 }), variant("default", { stock: 0, isDefault: true })];
    expect(initialVariant(variants)._id).toBe("default");
  });

  it("falls to the first variant when everything is sold out without a default", () => {
    const variants = [variant("first", { stock: 0 }), variant("second", { stock: 0 })];
    expect(initialVariant(variants)._id).toBe("first");
    expect(initialVariant([])).toBeNull();
  });
});

describe("chooseColour", () => {
  const variants = [
    variant("grey-256", { colour: "Gray", storage: "256GB", stock: 0, price: 700 }),
    variant("silver-256", { colour: "Silver", storage: "256GB", stock: 2, price: 800 }),
    variant("grey-512", { colour: "Gray", storage: "512GB", stock: 3, price: 900 }),
    variant("silver-512", { colour: "Silver", storage: "512GB", stock: 0, price: 950 }),
    variant("blue-512", { colour: "Blue", storage: "512GB", stock: 0, price: 990 }),
    variant("blue-1024", { colour: "Blue", storage: "1TB", stock: 1, price: 1090 }),
  ];

  it("keeps the current storage when the new colour has it in stock", () => {
    const pool = [
      variant("grey-128", { colour: "Gray", storage: "128GB", stock: 5, price: 600 }),
      variant("grey-512", { colour: "Gray", storage: "512GB", stock: 3, price: 900 }),
      variant("silver-512", { colour: "Silver", storage: "512GB", stock: 2, price: 950 }),
    ];
    expect(chooseColour(pool, pool[2], "Gray")._id).toBe("grey-512");
  });

  it("picks the first in-stock variant of the colour when the storage is out of stock", () => {
    expect(chooseColour(variants, variants[1], "Gray")._id).toBe("grey-512");
    expect(chooseColour(variants, variants[1], "Blue")._id).toBe("blue-1024");
    expect(chooseColour(variants, variants[1], "Silver")._id).toBe("silver-256");
  });

  it("falls to the same-storage sold-out variant when the whole colour is sold out", () => {
    const soldOut = [
      variant("red-256", { colour: "Red", storage: "256GB", stock: 0 }),
      variant("red-512", { colour: "Red", storage: "512GB", stock: 0 }),
    ];
    const current = variant("gray-512", { colour: "Gray", storage: "512GB", stock: 1 });
    expect(chooseColour(soldOut, current, "Red")._id).toBe("red-512");
  });

  it("falls to the first variant of the colour when nothing matches", () => {
    const soldOut = [
      variant("red-256", { colour: "Red", storage: "256GB", stock: 0 }),
      variant("red-512", { colour: "Red", storage: "512GB", stock: 0 }),
    ];
    const current = variant("gray", { colour: "Gray", storage: "1TB", stock: 1 });
    expect(chooseColour(soldOut, current, "Red")._id).toBe("red-256");
  });

  it("keeps the current variant for an unknown colour", () => {
    expect(chooseColour(variants, variants[1], "Purple")._id).toBe("silver-256");
  });
});

describe("chooseStorage", () => {
  const variants = [
    variant("grey-256", { colour: "Gray", storage: "256GB", stock: 0 }),
    variant("grey-512", { colour: "Gray", storage: "512GB", stock: 3 }),
    variant("silver-512", { colour: "Silver", storage: "512GB", stock: 2 }),
  ];

  it("selects the matching in-stock variant for the current colour", () => {
    expect(chooseStorage(variants, variants[0], "512GB")._id).toBe("grey-512");
  });

  it("ignores a missing storage", () => {
    expect(chooseStorage(variants, variants[0], "1TB")._id).toBe("grey-256");
  });

  it("ignores a sold-out storage", () => {
    const current = variants[1];
    expect(chooseStorage(variants, current, "256GB")._id).toBe("grey-512");
  });
});

describe("availableStorages and soldOutColour", () => {
  const variants = [
    variant("grey-256", { colour: "Gray", storage: "256GB", stock: 0 }),
    variant("grey-512", { colour: "Gray", storage: "512GB", stock: 3 }),
    variant("silver-256", { colour: "Silver", storage: "256GB", stock: 1 }),
    variant("silver-1024", { colour: "Silver", storage: "1TB", stock: 2 }),
    variant("silver-128", { colour: "Silver", storage: "128GB", stock: 0 }),
    variant("blue-256", { colour: "Blue", storage: "256GB", stock: 0 }),
  ];

  it("lists in-stock storages for a colour sorted by size", () => {
    expect(availableStorages(variants, "Silver")).toEqual(["256GB", "1TB"]);
    expect(availableStorages(variants, "Gray")).toEqual(["512GB"]);
    expect(availableStorages(variants, "Blue")).toEqual([]);
    expect(availableStorages(variants, "Unknown")).toEqual([]);
  });

  it("flags a colour as sold out only when all its variants have no stock", () => {
    expect(soldOutColour(variants, "Blue")).toBe(true);
    expect(soldOutColour(variants, "Gray")).toBe(false);
    expect(soldOutColour(variants, "Silver")).toBe(false);
    expect(soldOutColour(variants, "Unknown")).toBe(false);
  });
});
