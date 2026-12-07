require("dotenv").config();
const fs = require("fs/promises");
const path = require("path");
const mongoose = require("mongoose");
const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const Product = require("../models/productModel");
const User = require("../models/userModel");

const APPLY = process.argv.includes("--apply");
const ROOT = path.join(__dirname, "../../uploads");
const MIME = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

const env = process.env;
const required = [env.R2_ACCOUNT_ID, env.R2_ACCESS_KEY_ID, env.R2_SECRET_ACCESS_KEY, env.R2_BUCKET, env.R2_PUBLIC_URL];
if (!required.every(Boolean)) {
  console.error("All five R2_* keys must be set before migrating.");
  process.exit(1);
}
const publicUrl = env.R2_PUBLIC_URL.replace(/\/$/, "");
const client = new S3Client({
  region: "auto",
  endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  forcePathStyle: true,
  credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
});

const localPath = (kind, publicId) => {
  const file = String(publicId).replace(/^seed-/, "");
  const dir = kind === "products" && String(publicId).startsWith("seed-") ? "products/seed" : kind;
  return path.join(ROOT, dir, path.basename(file));
};

const uploadOne = async (kind, publicId) => {
  const file = localPath(kind, publicId);
  const buffer = await fs.readFile(file);
  await client.send(new PutObjectCommand({
    Bucket: env.R2_BUCKET,
    Key: publicId,
    Body: buffer,
    ContentType: MIME[path.extname(publicId).toLowerCase()] || "application/octet-stream",
  }));
  return file;
};

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const products = await Product.find({
    "images.url": { $regex: "^/uploads/" },
    status: { $ne: "deleted" },
  });
  const users = await User.find({ "avatar.url": { $regex: "^/uploads/" } });
  const productUpdates = [];
  const userUpdates = [];
  const localFiles = new Set();

  for (const product of products) {
    const images = product.images.map((image) => {
      if (!String(image.url).startsWith("/uploads/")) return image;
      if (APPLY) localFiles.add(localPath("products", image.publicId));
      return { ...image.toObject?.(), url: `${publicUrl}/${image.publicId}` };
    });
    productUpdates.push({ updateOne: { filter: { _id: product._id }, update: { $set: { images } } } });
  }
  for (const user of users) {
    if (!String(user.avatar?.url).startsWith("/uploads/")) continue;
    if (APPLY) localFiles.add(localPath("avatars", user.avatar.publicId));
    userUpdates.push({
      updateOne: {
        filter: { _id: user._id },
        update: { $set: { avatar: { ...user.avatar.toObject?.(), url: `${publicUrl}/${user.avatar.publicId}` } } },
      },
    });
  }

  console.log(`${APPLY ? "Applying" : "Dry run"}: ${productUpdates.length} products, ${userUpdates.length} avatars`);
  if (!APPLY) {
    await mongoose.disconnect();
    return;
  }

  for (const product of products) {
    for (const image of product.images) {
      if (String(image.url).startsWith("/uploads/")) await uploadOne("products", image.publicId);
    }
  }
  for (const user of users) {
    if (String(user.avatar?.url).startsWith("/uploads/")) await uploadOne("avatars", user.avatar.publicId);
  }
  if (productUpdates.length) await Product.bulkWrite(productUpdates);
  if (userUpdates.length) await User.bulkWrite(userUpdates);
  for (const file of localFiles) await fs.unlink(file).catch(() => {});
  console.log(`uploaded and rewrote ${productUpdates.length + userUpdates.length} rows; removed ${localFiles.size} local files`);
  await mongoose.disconnect();
})().catch(async (err) => {
  console.error(err.message);
  await mongoose.disconnect();
  process.exit(1);
});
