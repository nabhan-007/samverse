const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", "..", ".env") });
const mongoose = require("mongoose");
const Product = require("../models/productModel");
const Variant = require("../models/variantModel");
const Cart = require("../models/cartModel");
const Review = require("../models/reviewModel");
const variantService = require("../services/variantService");

const apply = process.argv.includes("--apply");

const slugify = (name) =>
  String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const storageIn = (name) => {
  const match = String(name).match(/^(.*?)\s+(\d+)\s*(GB|TB)\s*$/i);
  if (!match) return null;
  const unit = match[3].toUpperCase();
  return {
    base: match[1].trim(),
    storage: `${match[2]}${unit}`,
    size: Number(match[2]) * (unit === "TB" ? 1024 : 1),
  };
};

(async () => {
  await mongoose.connect(process.env.MONGO_URI);

  const products = await Product.find({ status: { $ne: "deleted" }, mergedInto: null });
  const groups = new Map();
  for (const product of products) {
    const parsed = storageIn(product.name);
    if (!parsed) continue;
    const key = parsed.base.toLowerCase();
    if (!groups.has(key)) groups.set(key, { base: parsed.base, members: [] });
    groups.get(key).members.push({ product, ...parsed });
  }
  const merges = [...groups.values()].filter((group) => group.members.length > 1);
  const withoutVariant = [];

  for (const product of products) {
    const count = await Variant.countDocuments({ product: product._id });
    if (count === 0) withoutVariant.push(product);
  }

  console.log(`${products.length} live products, ${withoutVariant.length} without options, ${merges.length} mergeable model groups`);
  for (const group of merges) {
    group.members.sort((a, b) => a.size - b.size);
    const parent = group.members[0];
    const targetSlug = slugify(group.base);
    const clash = await Product.exists({ _id: { $ne: parent.product._id }, slug: targetSlug });
    console.log(
      `- ${group.base}: ${group.members.map((m) => m.storage).join(" + ")} -> ${targetSlug}${clash ? " (slug taken, keeps old slug)" : ""}`,
    );
  }

  if (!apply) {
    console.log("dry run. rerun with --apply to create options and merge storage rows.");
    await mongoose.disconnect();
    return;
  }

  let created = 0;
  for (const product of products) {
    const before = await Variant.countDocuments({ product: product._id });
    await variantService.ensureDefault(product);
    if (before === 0) created += 1;
  }
  console.log(`created default option for ${created} products`);

  for (const group of merges) {
    group.members.sort((a, b) => a.size - b.size);
    const parentRow = group.members[0];
    const parent = await Product.findById(parentRow.product._id);
    const targetSlug = slugify(group.base);
    const clash = await Product.exists({ _id: { $ne: parent._id }, slug: targetSlug });

    parent.name = group.base;
    if (!clash) parent.slug = targetSlug;
    parent.specs = parent.specs || {};
    parent.specs.storageGB = group.members.map((member) => member.size);
    await parent.save();
    await variantService.ensureDefault(parent);

    for (const member of group.members.slice(1)) {
      const sibling = await Product.findById(member.product._id);
      const siblingVariant = await variantService.ensureDefault(sibling);
      await variantService.ensureDefault(parent);
      await Variant.updateOne(
        { _id: siblingVariant._id },
        { $set: { product: parent._id, isDefault: false } },
      );

      sibling.status = "unlisted";
      sibling.mergedInto = parent._id;
      sibling.homePlacement = "none";
      sibling.dealEndsAt = null;
      await sibling.save();

      await Review.updateMany({ product: sibling._id }, { $set: { product: parent._id } });

      const carts = await Cart.find({ "items.product": sibling._id });
      for (const cart of carts) {
        for (const item of cart.items) {
          if (String(item.product) === String(sibling._id)) {
            item.product = parent._id;
            item.variant = siblingVariant._id;
          }
        }
        await cart.save();
      }
      console.log(`- merged ${sibling.name} into ${parent.name}`);
    }
    await variantService.syncProduct(parent._id);
  }

  console.log("done. order line items keep their original product ids and names.");
  await mongoose.disconnect();
})().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect();
  process.exit(1);
});
