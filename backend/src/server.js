// Tests pass their own values with --env-file; loading backend/.env there would
// pull real SMTP, R2 and admin credentials into a disposable run.
if (process.env.NODE_ENV !== "test") require("dotenv").config();
const mongoose = require("mongoose");
const app = require("./app");
const connectDB = require("./config/db");

// Fail at boot, not on the first login, when a deployment is missing the two
// values every request depends on.
const missing = ["MONGO_URI", "JWT_SECRET"].filter((key) => !process.env[key]);
if (missing.length) {
  console.error(`Startup failed: missing ${missing.join(", ")}`);
  process.exit(1);
}

const PORT = process.env.PORT || 5000;

connectDB()
  .then(() => {
    const server = app.listen(PORT, () =>
      console.log(`API on http://localhost:${PORT}`),
    );

    // Finish in-flight requests and close the Mongo sockets before exiting.
    const shutdown = () => {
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
