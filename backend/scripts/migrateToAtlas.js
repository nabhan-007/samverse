// One-off: copy every collection from the local standalone mongod to Atlas,
// preserving _id values so existing references stay valid.
// Usage: node scripts/migrateToAtlas.js
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const mongoose = require("mongoose");

const LOCAL = "mongodb://127.0.0.1:27017/samverse";
const ATLAS = process.env.MONGO_URI;

const BATCH = 500;

const copyCollection = async (from, to, name) => {
  const docs = await from.db.collection(name).find({}).toArray();
  const existing = await to.db.collection(name).countDocuments({});
  if (existing > 0) {
    throw new Error(`${name}: Atlas already holds ${existing} documents, refusing to overwrite`);
  }
  for (let i = 0; i < docs.length; i += BATCH) {
    await to.db.collection(name).insertMany(docs.slice(i, i + BATCH), { ordered: true });
  }
  const after = await to.db.collection(name).countDocuments({});
  if (after !== docs.length) throw new Error(`${name}: copied ${after} of ${docs.length}`);
  return after;
};

(async () => {
  if (!ATLAS || !ATLAS.startsWith("mongodb")) {
    throw new Error("MONGO_URI must point at the Atlas cluster");
  }
  const local = await mongoose.createConnection(LOCAL).asPromise();
  const atlas = await mongoose.createConnection(ATLAS).asPromise();
  try {
    const names = (await local.db.listCollections().toArray())
      .map((c) => c.name)
      .filter((n) => !n.startsWith("system."))
      .sort();
    const report = {};
    for (const name of names) {
      report[name] = await copyCollection(local, atlas, name);
    }
    console.log(JSON.stringify({ collections: report }, null, 2));
  } finally {
    await local.close();
    await atlas.close();
  }
})().catch((err) => {
  console.error("migration failed:", err.message);
  process.exit(1);
});
