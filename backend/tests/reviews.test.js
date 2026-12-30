const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, test } = require("node:test");
const mongoose = require("mongoose");

const User = require("../src/models/userModel");
const Product = require("../src/models/productModel");
const Review = require("../src/models/reviewModel");
const Order = require("../src/models/orderModel");
const reviewService = require("../src/services/reviewService");
const messages = require("../src/constants/messages");

const suffix = `${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 6)}`.toLowerCase();
const userIds = [];
const productIds = [];
const reviewIds = [];
const orderIds = [];
let sequence = 0;

const makeUser = async (label) => {
  const user = await User.create({
    name: "Review Test User",
    email: `review-${label}-${suffix}-${++sequence}@samverse.test`,
    phone: null,
    passwordHash: "x",
    emailVerified: true,
  });
  userIds.push(user._id);
  return user;
};

const makeProduct = async () => {
  const images = [1, 2, 3].map((i) => ({
    url: `https://example.com/review-tests/${suffix}-${i}.jpg`,
    publicId: `review-tests-${suffix}-${sequence}-${i}`,
  }));
  const product = await Product.create({
    name: "Review Test Product",
    slug: `review-test-${suffix}-${++sequence}`,
    category: new mongoose.Types.ObjectId(),
    images,
    mrp: 1000,
    price: 1000,
    stock: 5,
  });
  productIds.push(product._id);
  return product;
};

const makeReview = async (userId, productId) => {
  const review = await Review.create({
    product: productId,
    user: userId,
    rating: 5,
    body: "Review body for service tests.",
    status: "approved",
  });
  reviewIds.push(review._id);
  return review;
};

const makeOrder = async (userId, productId, status, itemStatus = "active") => {
  const order = await Order.create({
    orderRef: `SV-REV-${suffix}-${++sequence}`,
    user: userId,
    status,
    items: [
      {
        product: productId,
        name: "Review Test Product",
        price: 1000,
        quantity: 1,
        lineTotal: 1000,
        status: itemStatus,
      },
    ],
    subtotal: 1000,
    totalDiscount: 0,
    total: 1000,
  });
  orderIds.push(order._id);
  return order;
};

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");
  await mongoose.connect(process.env.MONGO_URI);
});

after(async () => {
  if (orderIds.length) await Order.deleteMany({ _id: { $in: orderIds } });
  if (reviewIds.length) await Review.deleteMany({ _id: { $in: reviewIds } });
  if (productIds.length) await Product.deleteMany({ _id: { $in: productIds } });
  if (userIds.length) await User.deleteMany({ _id: { $in: userIds } });
  await mongoose.disconnect();
});

test("verified buyer excludes cancelled and returned orders and lines", async () => {
  const product = await makeProduct();
  const keptProduct = await makeProduct();
  const cancelledUser = await makeUser("cancelled");
  const returnedUser = await makeUser("returned");
  const deliveredUser = await makeUser("delivered");
  const partialUser = await makeUser("partial");
  const mixedLinesUser = await makeUser("mixed-lines");
  const returnedLineUser = await makeUser("returned-line");

  await makeOrder(cancelledUser._id, product._id, "cancelled", "cancelled");
  await makeOrder(returnedUser._id, product._id, "returned", "returned");
  await makeOrder(deliveredUser._id, product._id, "delivered");
  await makeOrder(partialUser._id, product._id, "placed", "cancelled");
  await makeOrder(returnedLineUser._id, product._id, "delivered", "returned");
  await makeOrder(mixedLinesUser._id, product._id, "placed", "cancelled");
  await Order.updateOne(
    { user: mixedLinesUser._id },
    {
      $push: {
        items: {
          product: keptProduct._id,
          name: "Review Test Product",
          price: 1000,
          quantity: 1,
          lineTotal: 1000,
          status: "active",
        },
      },
    },
  );
  await makeReview(cancelledUser._id, product._id);
  await makeReview(returnedUser._id, product._id);
  await makeReview(deliveredUser._id, product._id);
  await makeReview(partialUser._id, product._id);
  await makeReview(partialUser._id, keptProduct._id);
  await makeReview(mixedLinesUser._id, product._id);
  await makeReview(returnedLineUser._id, product._id);

  const { reviews } = await reviewService.listForProduct(String(product._id));
  const verifiedByUser = new Map(reviews.map((r) => [String(r.user), r.verifiedBuyer]));
  assert.equal(verifiedByUser.get(String(cancelledUser._id)), false);
  assert.equal(verifiedByUser.get(String(returnedUser._id)), false);
  assert.equal(verifiedByUser.get(String(deliveredUser._id)), true);
  assert.equal(verifiedByUser.get(String(partialUser._id)), false);
  assert.equal(verifiedByUser.get(String(mixedLinesUser._id)), false);
  assert.equal(verifiedByUser.get(String(returnedLineUser._id)), false);

  // An active line in a placed order still counts as a verified purchase.
  await Order.updateOne(
    { user: partialUser._id },
    { $set: { "items.$[].product": keptProduct._id, "items.$[].status": "active" } },
  );
  const kept = await reviewService.listForProduct(String(keptProduct._id));
  const keptReview = kept.reviews.find((r) => String(r.user) === String(partialUser._id));
  assert.equal(keptReview.verifiedBuyer, true);
});

test("toggleHelpful toggles atomically without duplicates or lost votes", async () => {
  const product = await makeProduct();
  const owner = await makeUser("owner");
  const voterA = await makeUser("voter-a");
  const voterB = await makeUser("voter-b");
  const review = await makeReview(owner._id, product._id);

  const [fromA, fromB] = await Promise.all([
    reviewService.toggleHelpful(voterA._id, review._id),
    reviewService.toggleHelpful(voterB._id, review._id),
  ]);
  assert.equal(fromA.helpfulByMe, true);
  assert.equal(fromB.helpfulByMe, true);

  const stored = await Review.findById(review._id).lean();
  assert.equal(stored.helpfulBy.length, 2);
  assert.equal(new Set(stored.helpfulBy.map(String)).size, 2);

  const offA = await reviewService.toggleHelpful(voterA._id, review._id);
  assert.equal(offA.helpfulByMe, false);
  assert.equal(offA.helpfulCount, 1);

  const offB = await reviewService.toggleHelpful(voterB._id, review._id);
  assert.equal(offB.helpfulByMe, false);
  assert.equal(offB.helpfulCount, 0);

  await assert.rejects(
    reviewService.toggleHelpful(owner._id, review._id),
    (err) => err.message === messages.review.ownHelpful,
  );
});

test("concurrent same-user helpful clicks toggle cleanly, never duplicate the voter", async () => {
  const product = await makeProduct();
  const owner = await makeUser("owner-race");
  const voter = await makeUser("voter-race");
  const review = await makeReview(owner._id, product._id);

  const responses = await Promise.all([
    reviewService.toggleHelpful(voter._id, review._id),
    reviewService.toggleHelpful(voter._id, review._id),
  ]);

  const stored = await Review.findById(review._id).lean();
  const entries = stored.helpfulBy.filter((id) => String(id) === String(voter._id));
  assert.equal(entries.length, 0, "two toggles from empty must return to empty");

  const on = responses.find((r) => r.helpfulByMe);
  const off = responses.find((r) => !r.helpfulByMe);
  assert.deepEqual(
    { helpfulByMe: on?.helpfulByMe, helpfulCount: on?.helpfulCount },
    { helpfulByMe: true, helpfulCount: 1 },
  );
  assert.deepEqual(
    { helpfulByMe: off?.helpfulByMe, helpfulCount: off?.helpfulCount },
    { helpfulByMe: false, helpfulCount: 0 },
  );
});
