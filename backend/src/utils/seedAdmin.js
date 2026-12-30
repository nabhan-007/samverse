require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/userModel");
const tokenService = require("../services/tokenService");

// Credentials live in backend/.env so a leak is fixed by editing the file and
// rerunning `npm run seed:admin`. The script also demotes every other admin:
// changing ADMIN_EMAIL must not leave the old account with admin access.
const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;
const name = (process.env.ADMIN_NAME || "Samverse Admin").trim();

if (!email || !password) {
  console.error(
    "Set ADMIN_EMAIL and ADMIN_PASSWORD in backend/.env, then rerun npm run seed:admin.",
  );
  process.exit(1);
}

if (
  password.length < 8 ||
  !/[A-Z]/.test(password) ||
  !/[a-z]/.test(password) ||
  !/\d/.test(password)
) {
  console.error(
    "ADMIN_PASSWORD must be at least 8 characters, with an upper case letter, a lower case letter and a number.",
  );
  process.exit(1);
}

(async () => {
  await mongoose.connect(process.env.MONGO_URI);

  const taken = await User.findOne({ email });
  if (taken && taken.role !== "admin") {
    console.error(
      `${email} belongs to a shopper account. Use another address or delete that account first.`,
    );
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const admin = await User.findOneAndUpdate(
    { email },
    {
      name,
      email,
      phone: null,
      passwordHash,
      role: "admin",
    },
    { upsert: true, returnDocument: "after" },
  );

  // Rotating the password must end existing admin refresh sessions.
  await tokenService.revokeAll(admin._id);

  const { modifiedCount } = await User.updateMany(
    { role: "admin", _id: { $ne: admin._id } },
    { $set: { role: "user" } },
  );

  console.log(`Admin ready: ${admin.email}`);
  console.log("Password set from ADMIN_PASSWORD (not printed).");
  console.log("Revoked previous admin sessions.");
  if (modifiedCount) console.log(`Demoted ${modifiedCount} other admin(s).`);

  await mongoose.disconnect();
})().catch(async (err) => {
  console.error(err.message);
  await mongoose.disconnect();
  process.exit(1);
});
