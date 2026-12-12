require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/userModel");

// Filler rows so the pager has three pages at the default 10 rows.
// Names are words, not digits: the profile validator rejects digits in a name,
// so "Demo User 1" could never be saved from the admin detail page.
const COUNT = 21;
const NAMES = [
  "Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf",
  "Hotel", "India", "Juliet", "Kilo", "Lima", "Mike", "November",
  "Oscar", "Papa", "Quebec", "Romeo", "Sierra", "Tango", "Uniform",
];
const DAY = 24 * 60 * 60 * 1000;

(async () => {
  const password = process.env.DEMO_PASSWORD;
  if (!password) {
    console.error("Set DEMO_PASSWORD before running this seed. Nothing created.");
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGO_URI);
  const passwordHash = await bcrypt.hash(password, 10);
  const base = Date.now() - COUNT * DAY;

  await User.deleteMany({ email: /^demo\d+@samverse\.test$/ });
  await User.insertMany(
    Array.from({ length: COUNT }, (_, i) => ({
      name: `Demo ${NAMES[i]}`,
      email: `demo${i + 1}@samverse.test`,
      phone: `+919876543${String(i).padStart(3, "0")}`,
      passwordHash,
      emailVerified: true,
      createdAt: new Date(base + i * DAY),
      updatedAt: new Date(base + i * DAY),
    })),
    { timestamps: false },
  );

  const total = await User.countDocuments({ role: "user" });
  console.log(`${COUNT} demo users ready, ${total} user rows`);
  console.log("remove them with: deleteMany({ email: /^demo\\d+@samverse\\.test$/ })");
  await mongoose.disconnect();
})();
