const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, test } = require("node:test");
const mongoose = require("mongoose");

const Category = require("../src/models/categoryModel");
const Offer = require("../src/models/offerModel");
const Product = require("../src/models/productModel");
const User = require("../src/models/userModel");
const cartService = require("../src/services/cartService");

const suffix = `${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 6)}`.toLowerCase();
const ids = { users: [], categories: [], products: [], offers: [] };

const makeProduct = async (category, n) => {
  const product = await Product.create({
    name: `Wishlist Round3 ${n}`,
    slug: `wishlist-round3-${suffix}-${n}`,
    description: "Wishlist offer pricing fixture.",
    brand: "Samverse Test",
    category: category._id,
    images: [1, 2, 3].map((i) => ({
      url: `https://example.com/wishlist/${suffix}-${n}-${i}.jpg`,
      publicId: `wishlist-${suffix}-${n}-${i}`,
    })),
    mrp: 1200,
    price: 1000,
    stock: 5,
    status: "active",
  });
  ids.products.push(product._id);
  return product;
};

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");
  await mongoose.connect(process.env.MONGO_URI);
});

after(async () => {
  await User.deleteMany({ _id: { $in: ids.users } });
  await Product.deleteMany({ _id: { $in: ids.products } });
  await Offer.deleteMany({ _id: { $in: ids.offers } });
  await Category.deleteMany({ _id: { $in: ids.categories } });
  await mongoose.disconnect();
});

test("wishlist uses offer pricing and hides unlisted-category products", async () => {
  const category = await Category.create({
    name: `Wishlist Cat ${suffix}`,
    slug: `wishlist-cat-${suffix}`,
  });
  ids.categories.push(category._id);
  const hiddenCategory = await Category.create({
    name: `Wishlist Hidden ${suffix}`,
    slug: `wishlist-hidden-${suffix}`,
    status: "unlisted",
  });
  ids.categories.push(hiddenCategory._id);

  const product = await makeProduct(category, 1);
  const hidden = await makeProduct(hiddenCategory, 2);
  const offer = await Offer.create({
    title: "Wishlist product offer",
    scope: "product",
    product: product._id,
    type: "percent",
    value: 25,
    isActive: true,
  });
  ids.offers.push(offer._id);

  const user = await User.create({
    name: "Wishlist Round3 User",
    email: `wishlist-round3-${suffix}@samverse.test`,
    passwordHash: "wishlist-round3-hash",
    role: "user",
    emailVerified: true,
    wishlist: [product._id, hidden._id],
  });
  ids.users.push(user._id);

  const data = await cartService.getWishlist(user._id);
  assert.equal(data.count, 1);
  assert.equal(String(data.items[0].productId), String(product._id));
  assert.equal(data.items[0].price, 750);
});
