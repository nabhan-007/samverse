const test = require("node:test");
const assert = require("node:assert/strict");
const { expandColourVariants } = require("../src/utils/seedVariants");

test("items without colours keep their existing variants rows", () => {
  const variants = [
    { storage: "128GB", mrp: 1000, price: 900, stock: 3 },
    { storage: "256GB", mrp: 1200, price: 1100, stock: 2 },
  ];
  assert.deepEqual(expandColourVariants({ variants }, "128GB"), variants);
  assert.deepEqual(expandColourVariants({ variants, colours: [] }, "128GB"), variants);
  assert.deepEqual(expandColourVariants({}, ""), []);
});

test("expands storage rows across colours with images and public ids", () => {
  const rows = expandColourVariants(
    {
      variants: [{ storage: "256GB", mrp: 90000, price: 80000, stock: 4 }],
      colours: [
        {
          name: "Titanium Gray",
          hex: "#6B6B6B",
          images: [{ publicId: "gray-1" }, { publicId: "gray-2" }],
        },
        { name: "Titanium Black", hex: "#111111", images: ["black-1"] },
      ],
    },
    "128GB",
  );

  assert.deepEqual(rows, [
    {
      storage: "256GB",
      colour: "Titanium Gray",
      colourHex: "#6B6B6B",
      mrp: 90000,
      price: 80000,
      stock: 2,
      images: [{ publicId: "gray-1" }, { publicId: "gray-2" }],
    },
    {
      storage: "256GB",
      colour: "Titanium Black",
      colourHex: "#111111",
      mrp: 90000,
      price: 80000,
      stock: 2,
      images: [{ publicId: "black-1" }],
    },
  ]);
});

test("expands every base storage row across every colour", () => {
  const rows = expandColourVariants(
    {
      variants: [
        { storage: "128GB", mrp: 70000, price: 65000, stock: 3 },
        { storage: "256GB", mrp: 80000, price: 75000, stock: 5 },
      ],
      colours: [
        { name: "Gray", hex: "#666666", images: [] },
        { name: "Black", hex: "#000000", images: [] },
      ],
    },
    "",
  );

  assert.equal(rows.length, 4);
  assert.deepEqual(
    rows.map((row) => [row.storage, row.colour, row.stock]),
    [
      ["128GB", "Gray", 2],
      ["128GB", "Black", 1],
      ["256GB", "Gray", 3],
      ["256GB", "Black", 2],
    ],
  );
});

test("splits base stock across colours with floor and remainder to earlier colours", () => {
  const item = (stock) => ({
    stock,
    mrp: 1000,
    price: 900,
    colours: [{ name: "A" }, { name: "B" }, { name: "C" }],
  });
  assert.deepEqual(
    expandColourVariants(item(4), "256GB").map((row) => row.stock),
    [2, 1, 1],
  );
  assert.deepEqual(
    expandColourVariants(item(10), "256GB").map((row) => row.stock),
    [4, 3, 3],
  );
  assert.deepEqual(
    expandColourVariants(item(0), "256GB").map((row) => row.stock),
    [0, 0, 0],
  );
});

test("colour-only products use the product storage, price, MRP and stock", () => {
  const rows = expandColourVariants(
    {
      name: "Galaxy Tab 256GB",
      specs: {},
      mrp: 50000,
      price: 45000,
      stock: 5,
      colours: [
        { name: "Silver", hex: "#cccccc", images: [{ publicId: "silver" }] },
        { name: "Graphite", hex: "#333333", images: [{ publicId: "graphite" }] },
      ],
    },
    "256GB",
  );

  assert.deepEqual(
    rows.map((row) => ({
      storage: row.storage,
      colour: row.colour,
      mrp: row.mrp,
      price: row.price,
      stock: row.stock,
    })),
    [
      { storage: "256GB", colour: "Silver", mrp: 50000, price: 45000, stock: 3 },
      { storage: "256GB", colour: "Graphite", mrp: 50000, price: 45000, stock: 2 },
    ],
  );
});

test("pads short colour image lists from the product gallery, leaving empty lists empty", () => {
  const rows = expandColourVariants(
    {
      stock: 3,
      mrp: 100,
      price: 90,
      images: [
        { publicId: "front" },
        { publicId: "back" },
        { publicId: "side" },
        { publicId: "extra" },
      ],
      colours: [
        { name: "Blue", images: [{ publicId: "blue-1" }, { publicId: "front" }] },
        { name: "Red", images: [{ publicId: "red-1" }] },
        { name: "Plain", images: [] },
      ],
    },
    "64GB",
  );

  assert.deepEqual(rows[0].images, [
    { publicId: "blue-1" },
    { publicId: "front" },
    { publicId: "back" },
  ]);
  assert.deepEqual(rows[1].images, [
    { publicId: "red-1" },
    { publicId: "front" },
    { publicId: "back" },
  ]);
  assert.deepEqual(rows[2].images, []);
});

test("padding stops once a colour has three images", () => {
  const productImages = Array.from({ length: 12 }, (_, index) => ({ publicId: `p${index}` }));
  const rows = expandColourVariants(
    {
      stock: 1,
      mrp: 100,
      price: 90,
      images: productImages,
      colours: [{ name: "Blue", images: [{ publicId: "blue-1" }] }],
    },
    "64GB",
  );
  assert.equal(rows[0].images.length, 3);
});

test("a colour without images gets an empty image list", () => {
  const rows = expandColourVariants(
    {
      stock: 1,
      mrp: 100,
      price: 90,
      colours: [
        { name: "Plain", hex: "#abcdef" },
        { name: "Empty", hex: "#fedcba", images: [] },
      ],
    },
    "64GB",
  );

  assert.deepEqual(rows[0].images, []);
  assert.deepEqual(rows[1].images, []);
});

test("ignores colour entries without a name", () => {
  const rows = expandColourVariants(
    {
      stock: 3,
      mrp: 100,
      price: 90,
      colours: [
        { hex: "#111111", images: [{ publicId: "missing-name" }] },
        { name: "  ", hex: "#222222" },
        { name: "Ocean Blue", hex: "#1e3a8a", images: [{ publicId: "blue" }] },
      ],
    },
    "128GB",
  );

  assert.equal(rows.length, 1);
  assert.equal(rows[0].colour, "Ocean Blue");
  assert.equal(rows[0].stock, 3);
  assert.deepEqual(rows[0].images, [{ publicId: "blue" }]);
});

test("all-nameless colours fall back to existing variants", () => {
  const variants = [{ storage: "128GB", mrp: 100, price: 90, stock: 2 }];
  assert.deepEqual(
    expandColourVariants(
      { variants, colours: [{ hex: "#111111" }, { name: "" }] },
      "128GB",
    ),
    variants,
  );
});
