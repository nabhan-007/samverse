const Order = require("../models/orderModel");

// Legacy statuses map onto the current ladder so old documents never strand;
// out_for_delivery is a current status now, so it is left untouched.
const LEGACY_STATUS = { pending: "placed", packed: "placed" };

const migrateOrders = async ({ apply = false } = {}) => {
  // Raw documents on purpose: Mongoose hydration fills schema defaults, which
  // would hide which stored orders actually need the write.
  const docs = await Order.collection.find({}).toArray();
  let changed = 0;

  for (const doc of docs) {
    const set = {};

    let status = doc.status;
    if (!status) status = "placed";
    else if (LEGACY_STATUS[status]) status = LEGACY_STATUS[status];
    if (status !== doc.status) set.status = status;

    if (!doc.paymentMethod) set.paymentMethod = "cod";

    // Legacy delivered orders have no deliveredAt; the return window and the
    // referral reward release are measured from it.
    if (status === "delivered" && !doc.deliveredAt) {
      set.deliveredAt = doc.updatedAt || doc.createdAt || new Date();
    }

    (doc.items || []).forEach((item, index) => {
      if (!item.status) set[`items.${index}.status`] = "active";
      if (!item.returnStatus) set[`items.${index}.returnStatus`] = "none";
      if (item.stockRestored === undefined)
        set[`items.${index}.stockRestored`] = false;
      if (item.cancelReason === undefined)
        set[`items.${index}.cancelReason`] = "";
      if (item.returnReason === undefined)
        set[`items.${index}.returnReason`] = "";
    });

    if (!doc.statusHistory?.length)
      set.statusHistory = [
        { status, at: doc.createdAt || new Date(), by: doc.user },
      ];

    if (Object.keys(set).length) {
      changed += 1;
      if (apply)
        await Order.collection.updateOne({ _id: doc._id }, { $set: set });
    }
  }

  return { total: docs.length, changed };
};

if (require.main === module) {
  require("dotenv").config();
  const mongoose = require("mongoose");
  const apply = process.argv.includes("--apply");

  (async () => {
    await mongoose.connect(process.env.MONGO_URI);
    const { total, changed } = await migrateOrders({ apply });
    console.log(
      `${apply ? "Migrated" : "Dry run"}: ${changed} of ${total} orders need the M18 fields`,
    );
    await mongoose.disconnect();
  })().catch(async (err) => {
    console.error(err.message);
    await mongoose.disconnect();
    process.exit(1);
  });
}

module.exports = { migrateOrders };
