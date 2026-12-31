// Tests pass their own values with --env-file; loading backend/.env there would
// pull real SMTP, R2 and admin credentials into a disposable run.
if (process.env.NODE_ENV !== "test") require("dotenv").config();
const mongoose = require("mongoose");
const app = require("./app");
const connectDB = require("./config/db");
const referralRewardService = require("./services/referralRewardService");
const { resolveStorage } = require("./utils/storageDriver");
const { parseReturnWindowDays } = require("./utils/returnWindow");
const { parseTrustProxy } = require("./utils/trustProxy");

const storage = resolveStorage();
if (storage.invalid) {
  console.error("Startup failed: STORAGE_DRIVER must be r2 or local");
  process.exit(1);
}
if (parseReturnWindowDays().invalid) {
  console.error("Startup failed: RETURN_WINDOW_DAYS must be a whole number of days, 0 or more");
  process.exit(1);
}
if (parseTrustProxy(process.env.TRUST_PROXY).invalid) {
  console.error(
    "Startup failed: TRUST_PROXY must be 0 (direct) or a whole number of proxy hops",
  );
  process.exit(1);
}

// Fail at boot, not on the first login or OTP, when a deployment is missing
// values it depends on. Production needs email and either R2 or an explicit
// STORAGE_DRIVER=local for a persistent self-hosted volume.
const required = ["MONGO_URI", "JWT_SECRET"];
if (process.env.NODE_ENV === "production") {
  required.push("FRONTEND_URL", "SMTP_HOST", "SMTP_USER", "SMTP_PASS");
}
if (storage.missing.length) required.push(...storage.missing);
const missing = required.filter((key) => !process.env[key]);
if (missing.length) {
  console.error(`Startup failed: missing ${missing.join(", ")}`);
  process.exit(1);
}
if (process.env.NODE_ENV === "production" && storage.driver === "local") {
  console.warn(
    "Startup warning: STORAGE_DRIVER=local - uploads stay on this server's disk and need a persistent volume.",
  );
}

const PORT = process.env.PORT || 5000;

connectDB()
  .then(() => {
    const server = app.listen(PORT, "127.0.0.1", () =>
      console.log(`API on http://localhost:${PORT}`),
    );

    // Wallet reads and checkouts release due rewards lazily; the hourly sweep
    // catches rewards whose window closed while nobody was reading the wallet.
    // One batch at a time, capped, so a slow run cannot overlap the next tick.
    let rewardSweepRunning = false;
    const rewardSweep = setInterval(async () => {
      if (rewardSweepRunning) return;
      rewardSweepRunning = true;
      try {
        await referralRewardService.releaseDueReferralRewards(new Date(), {
          limit: 500,
        });
      } catch (err) {
        console.error("Referral reward sweep failed:", err.message);
      } finally {
        rewardSweepRunning = false;
      }
    }, 60 * 60 * 1000);
    rewardSweep.unref();

    // Finish in-flight requests and close the Mongo sockets before exiting.
    const shutdown = () => {
      clearInterval(rewardSweep);
      server.close(() => {
        mongoose.disconnect().finally(() => process.exit(0));
      });
    };
    process.on("SIGTERM", shutdown);
    process.on("SIGINT", shutdown);
  })
  .catch((err) => {
    console.error("Startup failed:", err.message);
    process.exit(1);
  });
