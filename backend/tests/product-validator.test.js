const test = require("node:test");
const assert = require("node:assert/strict");
const { validateProduct } = require("../src/validators/productValidator");

const base = {
  name: "Galaxy S24 Ultra",
  category: "0123456789abcdef01234567",
  mrp: "129999",
  price: "114999",
  stock: "10",
};

const withSpecs = (specs) => ({ ...base, specs: JSON.stringify(specs) });

test("a complete valid product passes", () => {
  assert.deepEqual(validateProduct(base), {});
});

test("product names reject special characters and markup", () => {
  assert.match(validateProduct({ ...base, name: "Galaxy <S24>" }).name, /only/);
  assert.match(validateProduct({ ...base, name: "Galaxy @ Home" }).name, /only/);
  assert.equal(validateProduct({ ...base, name: "Galaxy S24 Ultra 5G (256GB) - Titanium" }).name, undefined);
});

test("selling price must be positive and cannot exceed MRP", () => {
  assert.match(validateProduct({ ...base, price: "0" }).price, /valid selling price/);
  assert.match(validateProduct({ ...base, price: "130000" }).price, /greater than MRP/);
  assert.equal(validateProduct({ ...base, price: "129999" }).price, undefined);
});

test("MRP must be positive", () => {
  assert.match(validateProduct({ ...base, mrp: "0" }).mrp, /valid MRP/);
});

test("prices must be whole rupee amounts", () => {
  assert.match(validateProduct({ ...base, price: "129999.5" }).price, /valid selling price/);
  assert.match(validateProduct({ ...base, mrp: "129999.5" }).mrp, /valid MRP/);
  // An invalid MRP must not cascade a second error onto a valid price.
  assert.equal(validateProduct({ ...base, mrp: "99.5", price: "100" }).price, undefined);
});

test("stock must be a whole number, zero or more", () => {
  assert.match(validateProduct({ ...base, stock: "1.5" }).stock, /whole number/);
  assert.match(validateProduct({ ...base, stock: "-1" }).stock, /whole number/);
  assert.equal(validateProduct({ ...base, stock: "0" }).stock, undefined);
});

test("RAM and storage must be whole numbers greater than zero", () => {
  assert.equal(validateProduct(withSpecs({ ramGB: [8, 12], storageGB: [256, 512] }))["specs.ramGB"], undefined);
  assert.match(validateProduct(withSpecs({ ramGB: [8, 12.5] }))["specs.ramGB"], /whole numbers/);
  assert.match(validateProduct(withSpecs({ ramGB: [0] }))["specs.ramGB"], /whole numbers/);
  assert.match(validateProduct(withSpecs({ storageGB: "256, 512.5" }))["specs.storageGB"], /whole numbers/);
});

test("display size may be decimal but must be positive", () => {
  assert.equal(validateProduct(withSpecs({ displaySize: 6.8 }))["specs.displaySize"], undefined);
  assert.match(validateProduct(withSpecs({ displaySize: 0 }))["specs.displaySize"], /greater than 0/);
});

test("unreadable specifications are rejected", () => {
  assert.match(validateProduct({ ...base, specs: "{not json" }).specs, /Could not read/);
});

test("missing specifications stay optional", () => {
  assert.equal(validateProduct(base).specs, undefined);
});
