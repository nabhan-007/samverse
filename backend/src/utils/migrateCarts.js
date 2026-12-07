require("dotenv").config();
const mongoose = require("mongoose");
const User = require("../models/userModel");
const Cart = require("../models/cartModel");

// One-off: move legacy User.cart arrays into Cart documents, then drop the field.
(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const users = await User.find({ "cart.0": { $exists: true } }).select("cart");
  let moved = 0;
  for (const user of users) {
    const items = (user.cart || [])
      .filter((item) => item?.product && Number(item.quantity) > 0)
      .map((item) => ({ product: item.product, quantity: item.quantity }));
    if (!items.length) continue;
    await Cart.updateOne(
      { user: user._id },
      { $setOnInsert: { user: user._id, items: [] }, $addToSet: { items: { $each: items } } },
      { upsert: true },
    );
    moved += 1;
  }
  await User.updateMany({}, { $unset: { cart: "" } });
  console.log(`moved ${moved} user carts into ${await Cart.countDocuments({ user: { $exists: true } })} Cart documents`);
  await mongoose.disconnect();
})().catch(async (err) => {
  console.error(err.message);
  await mongoose.disconnect();
  process.exit(1);
});
