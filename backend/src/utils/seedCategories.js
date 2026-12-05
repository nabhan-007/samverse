require("dotenv").config();
const mongoose = require("mongoose");
const Category = require("../models/categoryModel");

// The fallback category must always exist: deleting a category reassigns its
// products here, and it cannot be deleted or renamed from the console.
(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  let row = await Category.findOne({ slug: "uncategorized" });
  if (!row) {
    row = await Category.create({
      name: "Uncategorized",
      slug: "uncategorized",
      isSystem: true,
      status: "active",
    });
    console.log(`Created Uncategorized (${row._id})`);
  } else {
    console.log(`Uncategorized already present (${row._id})`);
  }
  await mongoose.disconnect();
})().catch(async (err) => {
  console.error(err.message);
  await mongoose.disconnect();
  process.exit(1);
});
