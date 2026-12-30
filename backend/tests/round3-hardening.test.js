const assert = require("node:assert/strict");
const { test } = require("node:test");

const PaymentAttempt = require("../src/models/paymentAttemptModel");
const Product = require("../src/models/productModel");
const Variant = require("../src/models/variantModel");
const Order = require("../src/models/orderModel");
const Review = require("../src/models/reviewModel");
const Offer = require("../src/models/offerModel");
const User = require("../src/models/userModel");

const hasIndex = (model, keys, options = {}) =>
  model.schema
    .indexes()
    .some(
      ([indexKeys, indexOptions]) =>
        JSON.stringify(indexKeys) === JSON.stringify(keys) &&
        Object.entries(options).every(
          ([key, value]) => JSON.stringify(indexOptions?.[key]) === JSON.stringify(value),
        ),
    );

test("round 3 declares compound indexes for hot list queries", () => {
  assert.ok(
    hasIndex(Product, { status: 1, mergedInto: 1, category: 1, createdAt: -1 }),
    "catalog product index",
  );
  assert.ok(
    hasIndex(Product, { status: 1, homePlacement: 1, homeRank: -1, createdAt: -1 }),
    "home product index",
  );
  assert.ok(hasIndex(Variant, { product: 1, status: 1 }), "variant lookup index");
  assert.ok(hasIndex(Order, { total: -1, createdAt: -1 }), "order total desc index");
  assert.ok(hasIndex(Order, { total: 1, createdAt: -1 }), "order total asc index");
  assert.ok(
    hasIndex(Review, { product: 1, status: 1, createdAt: -1 }),
    "product review index",
  );
  assert.ok(hasIndex(Review, { status: 1, createdAt: -1 }), "review moderation index");
  assert.ok(hasIndex(Offer, { scope: 1, createdAt: -1 }), "offer scope index");
  assert.ok(hasIndex(User, { role: 1, createdAt: -1 }), "admin user list index");
});

test("PaymentAttempt expires only failed/expired attempts after a 7 day retention", () => {
  const ttl = PaymentAttempt.schema
    .indexes()
    .find(([keys, options]) => keys.expiresAt === 1 && options?.expireAfterSeconds === 7 * 24 * 60 * 60);
  assert.ok(ttl, "TTL index on expiresAt with 7 day retention");
  assert.equal(ttl[1].name, "expired_failed_attempts_ttl");
  assert.deepEqual(ttl[1].partialFilterExpression, {
    status: { $in: ["expired", "failed"] },
  });
});
