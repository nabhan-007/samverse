const assert = require("node:assert/strict");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, test } = require("node:test");
const mongoose = require("mongoose");

const Order = require("../src/models/orderModel");
const User = require("../src/models/userModel");
const { migrateOrders } = require("../src/utils/migrateOrders");

let userId;
const orderRefs = [];

const legacyOrder = () => ({
  orderRef: `SV-TEST-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
  user: userId,
  items: [
    {
      product: new mongoose.Types.ObjectId(),
      variant: null,
      variantLabel: "",
      name: "Legacy Item",
      mrp: 100,
      price: 90,
      quantity: 2,
      lineTotal: 180,
    },
  ],
  address: { name: "Test", city: "Kochi", state: "Kerala", pin: "682001" },
  discounts: [],
  subtotal: 180,
  totalDiscount: 0,
  total: 180,
  createdAt: new Date(),
  updatedAt: new Date(),
});

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");
  await mongoose.connect(process.env.MONGO_URI);
  await Promise.all([User.init(), Order.init()]);

  const user = await User.create({
    name: "Order Model Test",
    email: `order-model-${Date.now().toString(36)}@samverse.test`,
    phone: null,
    passwordHash: "not-a-real-hash",
    emailVerified: true,
  });
  userId = user._id;
});

after(async () => {
  if (mongoose.connection.readyState !== 0) {
    await Order.deleteMany({ orderRef: { $in: orderRefs } });
    await User.deleteMany({ _id: userId });
  }
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});

test("new orders default to the decision 7 ladder, COD and active items", async () => {
  const order = await Order.create({
    ...legacyOrder(),
    items: [
      {
        product: new mongoose.Types.ObjectId(),
        name: "Fresh Item",
        price: 50,
        quantity: 1,
        lineTotal: 50,
      },
    ],
    subtotal: 50,
    total: 50,
  });
  orderRefs.push(order.orderRef);

  assert.equal(order.status, "placed");
  assert.equal(order.paymentMethod, "cod");
  assert.equal(order.items[0].status, "active");
  assert.equal(order.items[0].returnStatus, "none");
  assert.equal(order.items[0].stockRestored, false);
  assert.equal(order.deliveredAt, null);
  assert.equal(order.cancelledAt, null);
});

test("migration fills legacy orders and a second run changes nothing", async () => {
  const legacy = legacyOrder();
  orderRefs.push(legacy.orderRef);
  // Raw insert bypasses schema defaults, exactly like a pre-1.1 document.
  const { insertedId } = await Order.collection.insertOne(legacy);

  const dry = await migrateOrders({ apply: false });
  assert.ok(dry.changed >= 1, "dry run must report the legacy order");
  const rawBefore = await Order.collection.findOne({ _id: insertedId });
  assert.equal(rawBefore.status, undefined, "dry run must not write");

  await migrateOrders({ apply: true });

  const order = await Order.findById(insertedId);
  assert.equal(order.status, "placed");
  assert.equal(order.paymentMethod, "cod");
  assert.equal(order.items[0].status, "active");
  assert.equal(order.items[0].returnStatus, "none");
  assert.equal(order.items[0].stockRestored, false);
  assert.equal(order.items[0].cancelReason, "");
  assert.equal(order.statusHistory.length, 1);
  assert.equal(order.statusHistory[0].status, "placed");
  assert.equal(String(order.statusHistory[0].by), String(userId));

  // Idempotent: apply migrated every order in the database, so a fresh dry
  // run finds nothing left to change.
  const afterApply = await migrateOrders({ apply: false });
  assert.equal(afterApply.changed, 0);
});

test("migration maps packed to placed, keeps out_for_delivery and backfills deliveredAt", async () => {
  const packed = legacyOrder();
  packed.status = "packed";
  const outForDelivery = legacyOrder();
  outForDelivery.status = "out_for_delivery";
  const delivered = legacyOrder();
  delivered.status = "delivered";
  delivered.createdAt = new Date("2026-01-01T00:00:00.000Z");
  delivered.updatedAt = new Date("2026-01-05T12:00:00.000Z");
  for (const doc of [packed, outForDelivery, delivered]) orderRefs.push(doc.orderRef);

  const inserted = await Order.collection.insertMany([packed, outForDelivery, delivered]);

  await migrateOrders({ apply: true });

  const packedDoc = await Order.findById(inserted.insertedIds[0]).lean();
  assert.equal(packedDoc.status, "placed");
  assert.equal(packedDoc.statusHistory[0].status, "placed");

  const outDoc = await Order.findById(inserted.insertedIds[1]).lean();
  assert.equal(outDoc.status, "out_for_delivery");
  assert.equal(outDoc.deliveredAt, undefined);

  const deliveredDoc = await Order.findById(inserted.insertedIds[2]).lean();
  assert.equal(deliveredDoc.status, "delivered");
  assert.equal(deliveredDoc.deliveredAt.toISOString(), "2026-01-05T12:00:00.000Z");
});
