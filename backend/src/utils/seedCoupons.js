require("dotenv").config();
const mongoose = require("mongoose");
const Coupon = require("../models/couponModel");
const Category = require("../models/categoryModel");
const User = require("../models/userModel");

const CHRISTMAS_END = new Date("2026-12-26T23:59:59+05:30");

// Idempotent demo offers. Rerunning updates rule fields by code and preserves
// usedCount so seeded counters are not reset mid-demo.
const buildOffers = async () => {
  const phones = await Category.findOne({ slug: "phones" }).select("_id");
  const admin = await User.findOne({ role: "admin" }).select("_id");
  return [
    {
      code: "WELCOME100",
      description: "₹100 off your first order over ₹999",
      type: "flat", value: 100, minCartValue: 999, maxDiscount: null,
      expiresAt: null, maxUses: null, maxUsesPerUser: 1,
      scope: "all", categoryIds: [], productIds: [],
      eligibleCities: [], eligibleStates: [], stackGroup: "catalog", isActive: true,
      createdBy: admin?._id,
    },
    {
      code: "CHRISTMAS10",
      description: "Christmas offer: 10% off up to ₹2,000",
      type: "percent", value: 10, minCartValue: 4999, maxDiscount: 2000,
      expiresAt: CHRISTMAS_END, maxUses: null, maxUsesPerUser: null,
      scope: "all", categoryIds: [], productIds: [],
      eligibleCities: [], eligibleStates: [], stackGroup: "catalog", isActive: true,
      createdBy: admin?._id,
    },
    {
      code: "XMAS300",
      description: "Christmas phone offer: ₹300 off phones over ₹14,999",
      type: "flat", value: 300, minCartValue: 14999, maxDiscount: null,
      expiresAt: CHRISTMAS_END, maxUses: null, maxUsesPerUser: null,
      scope: phones ? "category" : "all", categoryIds: phones ? [phones._id] : [], productIds: [],
      eligibleCities: [], eligibleStates: [], stackGroup: "payment", isActive: true,
      createdBy: admin?._id,
    },
    {
      code: "FESTIVE5",
      description: "Festive 5% off up to ₹1,000 on orders over ₹1,999",
      type: "percent", value: 5, minCartValue: 1999, maxDiscount: 1000,
      expiresAt: CHRISTMAS_END, maxUses: null, maxUsesPerUser: null,
      scope: "all", categoryIds: [], productIds: [],
      eligibleCities: [], eligibleStates: [], stackGroup: "payment", isActive: true,
      createdBy: admin?._id,
    },
    {
      code: "NEWYEAR15",
      description: "New Year preview: 15% off up to ₹3,000 over ₹9,999",
      type: "percent", value: 15, minCartValue: 9999, maxDiscount: 3000,
      expiresAt: new Date("2027-01-02T23:59:59+05:30"), maxUses: null, maxUsesPerUser: null,
      scope: "all", categoryIds: [], productIds: [],
      eligibleCities: [], eligibleStates: [], stackGroup: "payment", isActive: true,
      createdBy: admin?._id,
    },
  ];
};

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const offers = await buildOffers();
  for (const offer of offers) {
    const { code, ...fields } = offer;
    await Coupon.findOneAndUpdate(
      { code },
      { $set: fields, $setOnInsert: { code, usedCount: 0 } },
      { upsert: true },
    );
  }
  console.log(`seeded ${offers.length} coupons: ${offers.map((o) => o.code).join(", ")}`);
  await mongoose.disconnect();
})().catch(async (err) => {
  console.error(err.message);
  await mongoose.disconnect();
  process.exit(1);
});
