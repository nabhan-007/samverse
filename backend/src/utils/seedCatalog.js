require("dotenv").config();
const fs = require("fs/promises");
const path = require("path");
const mongoose = require("mongoose");
const Category = require("../models/categoryModel");
const Product = require("../models/productModel");

const ASSETS = path.join(__dirname, "../../seed-assets/products");
const SERVED = path.join(__dirname, "../../uploads/products/seed");
const CATEGORY_BY_SLUG = {
  "galaxy-s24-ultra": "phones",
  "galaxy-s24": "phones",
  "galaxy-z-fold5": "phones",
  "galaxy-z-flip5": "phones",
  "galaxy-s23-ultra": "phones",
  "galaxy-tab-s9": "tablets",
  "galaxy-watch6": "watches",
};

const CATEGORIES = [
  { name: "Phones", slug: "phones" },
  { name: "Tablets", slug: "tablets" },
  { name: "Watches", slug: "watches" },
  { name: "Earbuds", slug: "earbuds" },
];

// Idempotent: a second run updates the same rows instead of duplicating them.
(async () => {
  const manifest = JSON.parse(await fs.readFile(path.join(ASSETS, "manifest.json"), "utf8"));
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
    const categorySlug = CATEGORY_BY_SLUG[item.slug];
    if (!categorySlug) throw new Error(`No category mapped for ${item.slug}`);
    const category = await Category.findOne({ slug: categorySlug });

    const images = [];
    for (const image of item.images) {
      const file = path.basename(image.publicId).replace(/^seed-/, "");
      await fs.copyFile(path.join(ASSETS, file), path.join(SERVED, file));
      images.push(image);
    }

    await Product.findOneAndUpdate(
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
          status: "active",
        },
      },
      { upsert: true },
    );
    count += 1;
  }

  console.log(`${count} products seeded from ${manifest.length} manifest entries`);
  console.log(`images served from /uploads/products/seed/`);
  console.log(`attribution: backend/seed-assets/products/ATTRIBUTION.md`);
  await mongoose.disconnect();
})().catch(async (err) => {
  console.error(err.message);
  await mongoose.disconnect();
  process.exit(1);
});
