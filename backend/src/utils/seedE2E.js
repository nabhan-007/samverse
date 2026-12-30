// Playwright passes tests/e2e.env with --env-file; loading backend/.env here
// would pull the real database and credentials into a disposable run.
if (process.env.NODE_ENV !== "test") require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/userModel");
const Address = require("../models/addressModel");
const Category = require("../models/categoryModel");
const Product = require("../models/productModel");
const Coupon = require("../models/couponModel");
const Offer = require("../models/offerModel");
const variantService = require("../services/variantService");

// Fixed id so the browser spec can open the blocked product without a lookup.
const UNLISTED_PRODUCT_ID = "6e2e00000000000000000001";

// Fixture data for the browser tests. The name guard below is the only thing
// that lets this script drop a database, so it refuses anything not *_e2e.
const required = [
  "MONGO_URI",
  "E2E_ADMIN_EMAIL",
  "E2E_ADMIN_PASSWORD",
  "E2E_USER_EMAIL",
  "E2E_USER_PASSWORD",
  "E2E_BUYER_EMAIL",
  "E2E_BUYER_PASSWORD",
];
const missing = required.filter((key) => !process.env[key]);
if (missing.length) {
  console.error(
    `Missing ${missing.join(", ")}. Run through Playwright or with --env-file=tests/e2e.env.`,
  );
  process.exit(1);
}

const clean = process.argv.includes("--clean");
const hash = (password) => bcrypt.hashSync(password, 10);

const user = (email, password, name, role = "user") => ({
  name,
  email,
  passwordHash: hash(password),
  role,
  emailVerified: true,
});

const address = (userId) => ({
  userId,
  name: "E2E Buyer",
  label: "Home",
  address: "1 Test Street",
  city: "Kozhikode",
  state: "Kerala",
  pin: "673001",
  phone: "9876543210",
  isDefault: true,
});

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.name;
  if (!db.endsWith("_e2e")) {
    throw new Error(
      `Refusing to reset "${db}": the database name must end in _e2e`,
    );
  }

  await mongoose.connection.dropDatabase();

  if (clean) {
    console.log(`e2e database ${db} dropped`);
  } else {
    const admin = await User.create(
      user(
        process.env.E2E_ADMIN_EMAIL,
        process.env.E2E_ADMIN_PASSWORD,
        "E2E Admin",
        "admin",
      ),
    );
    const shopper = await User.create(
      user(process.env.E2E_USER_EMAIL, process.env.E2E_USER_PASSWORD, "E2E Shopper"),
    );
    // Wallet balance funds the e2e wallet-payment test (product price 499 - 100 offer).
    const buyer = await User.create({
      ...user(process.env.E2E_BUYER_EMAIL, process.env.E2E_BUYER_PASSWORD, "E2E Buyer"),
      walletBalance: 2000,
    });

    await Address.create([address(shopper._id), address(buyer._id)]);

    const category = await Category.create({
      name: "E2E Devices",
      slug: "e2e-devices",
      status: "active",
    });

    const product = await Product.create({
      name: "E2E Test Phone",
      slug: "e2e-test-phone",
      description: "Fixture product for browser tests.",
      brand: "E2E",
      category: category._id,
      // The schema wants 3-10 images; the tests never look at them, so point
      // them at an endpoint that exists instead of shipping binaries.
      images: [1, 2, 3].map((n) => ({
        url: "/health",
        publicId: `e2e-${n}`,
      })),
      mrp: 599,
      price: 499,
      stock: 25,
      codEligible: true,
      status: "active",
    });
    await variantService.ensureDefault(product);
    await variantService.syncProduct(product._id);

    await Product.create({
      _id: new mongoose.Types.ObjectId(UNLISTED_PRODUCT_ID),
      name: "E2E Unlisted Phone",
      slug: "e2e-unlisted-phone",
      description: "Blocked fixture product for browser tests.",
      brand: "E2E",
      category: category._id,
      images: [1, 2, 3].map((n) => ({ url: "/health", publicId: `e2e-unlisted-${n}` })),
      mrp: 1000,
      price: 900,
      stock: 5,
      codEligible: true,
      status: "unlisted",
    });

    await Offer.create({
      title: "E2E Deal",
      description: "E2E fixture offer",
      scope: "product",
      product: product._id,
      type: "flat",
      value: 100,
      isActive: true,
      createdBy: admin._id,
    });

    await Coupon.create({
      code: "E2E10",
      description: "E2E fixture coupon",
      type: "flat",
      value: 100,
      minCartValue: 0,
      scope: "all",
      stackGroup: "catalog",
      isActive: true,
      createdBy: admin._id,
    });

    await Offer.create({
      title: "E2E Referral",
      description: "E2E fixture referral offer",
      scope: "referral",
      type: "flat",
      value: 50,
      code: "E2EREF",
      token: "e2ereferraltoken",
      maxUses: 10,
      isActive: true,
      createdBy: admin._id,
    });

    console.log(`e2e data ready in ${db}: 3 users, 2 products, 2 offers, 1 coupon`);
  }

  await mongoose.disconnect();
})().catch(async (err) => {
  console.error(err.message);
  await mongoose.disconnect();
  process.exit(1);
});
