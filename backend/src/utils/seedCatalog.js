require("dotenv").config();
const fs = require("fs/promises");
const path = require("path");
const mongoose = require("mongoose");
const Category = require("../models/categoryModel");
const Product = require("../models/productModel");
const variantService = require("../services/variantService");
const seedVariants = require("./seedVariants");

const ASSETS = path.join(__dirname, "../../seed-assets/products");
const SERVED = path.join(__dirname, "../../uploads/products/seed");
const R2_KEYS = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "R2_PUBLIC_URL"];
const useR2 = R2_KEYS.every((key) => process.env[key]);
const CATEGORIES = [
  { name: "Phones", slug: "phones" },
  { name: "Tablets", slug: "tablets" },
  { name: "Watches", slug: "watches" },
  { name: "Earbuds", slug: "earbuds" },
];

// Idempotent: a second run updates the same rows instead of duplicating them.
// Pass slugs to reseed only those rows; the delete sweep then stays off.
const ONLY = process.argv.slice(2);
(async () => {
  const full = JSON.parse(await fs.readFile(path.join(ASSETS, "manifest.json"), "utf8"));
  const manifest = ONLY.length ? full.filter((item) => ONLY.includes(item.slug)) : full;
  await fs.mkdir(SERVED, { recursive: true });

  await mongoose.connect(process.env.MONGO_URI);

  for (const category of CATEGORIES) {
    await Category.findOneAndUpdate(
      { slug: category.slug },
      { $set: { name: category.name, status: "active", isSystem: false } },
      { upsert: true },
    );
  }

  let count = 0;
  for (const item of manifest) {
    const category = await Category.findOne({ slug: item.category });
    if (!category) throw new Error(`No category for ${item.slug}`);

    const colourItems = (item.colours || []).flatMap((colour) => colour.images || []);
    if (!useR2) {
      // Local storage serves copied files; product and colour photos both need a copy.
      const files = new Set(
        [...item.images, ...colourItems].map((image) =>
          path.basename(image.publicId).replace(/^seed-/, ""),
        ),
      );
      await fs.mkdir(SERVED, { recursive: true });
      for (const file of files) await fs.copyFile(path.join(ASSETS, file), path.join(SERVED, file));
    }
    const publicUrl = useR2 ? `${process.env.R2_PUBLIC_URL.replace(/\/$/, "")}/` : null;
    const served = (image) => (publicUrl ? { ...image, url: `${publicUrl}${image.publicId}` } : image);
    const images = item.images.map(served);

    const merged = await Product.findOne({ slug: item.slug }).select("mergedInto");
    if (merged?.mergedInto) continue;

    const product = await Product.findOneAndUpdate(
      { slug: item.slug },
      {
        $set: {
          name: item.name,
          slug: item.slug,
          description: item.description,
          brand: item.brand,
          category: category._id,
          images,
          mrp: item.mrp,
          price: item.price,
          stock: item.stock,
          highlights: item.highlights,
          specs: item.specs || {},
          codEligible: item.codEligible !== false,
          homePlacement: item.homePlacement || "none",
          dealEndsAt: item.dealEndsAt ? new Date(item.dealEndsAt) : null,
          status: "active",
        },
      },
      { upsert: true, new: true },
    );
    const rows = seedVariants.expandColourVariants(
      item,
      variantService.storageFromName({ name: item.name, specs: item.specs || {} }),
    );
    if (rows.length) {
      // Product.images holds only the default colour gallery (3-10 images); pass the
      // other colour option images so new variant rows may claim their own photos.
      await variantService.replaceVariants(product._id, rows, colourItems.map(served));
    } else {
      await variantService.applyProductFields(product);
      await variantService.syncProduct(product._id);
    }
    count += 1;
  }

  const slugs = full.map((item) => item.slug);
  if (!ONLY.length) {
    await Product.updateMany(
      { slug: { $nin: slugs }, status: { $ne: "deleted" }, mergedInto: null, "images.publicId": { $regex: /^seed-/ } },
      { $set: { status: "deleted" } },
    );
  }

  console.log(`${count} products seeded from ${manifest.length} manifest entries`);
  console.log(`images served from ${useR2 ? process.env.R2_PUBLIC_URL : "/uploads/products/seed/"}`);
  console.log(`attribution: backend/seed-assets/products/ATTRIBUTION.md`);
  await mongoose.disconnect();
})().catch(async (err) => {
  console.error(err.message);
  await mongoose.disconnect();
  process.exit(1);
});
