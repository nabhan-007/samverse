const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const path = require("path");
const authRoutes = require("./routes/authRoutes");
const errorHandler = require("./middlewares/errorMiddleware");
const userRoutes = require("./routes/userRoutes");
const adminRoutes = require("./routes/adminRoutes");
const catalogRoutes = require("./routes/catalogRoutes");
const guestCartRoutes = require("./routes/guestCartRoutes");
const { generalLimiter } = require("./middlewares/rateLimitMiddleware");
const imageStore = require("./utils/imageStore");

const app = express();

// The tunnel puts one proxy in front of Express, so req.ip is the visitor and
// not the tunnel itself. A deployment without a proxy must set TRUST_PROXY=0,
// otherwise X-Forwarded-For lets a caller change its own limiter key.
const trustProxy = process.env.TRUST_PROXY;
app.set(
  "trust proxy",
  trustProxy === undefined || trustProxy === "" ? 1 : Number(trustProxy) || 0,
);
app.use(helmet());

// Cookies need credentials, so the allowed origins are explicit. The SPA talks
// to /api on its own origin; this list covers direct calls from the dev server
// and from the public tunnel URL.
const webOrigins = [
  process.env.FRONTEND_URL,
  "http://localhost:5173",
].filter(Boolean);
app.use(
  cors({ origin: webOrigins.length ? webOrigins : true, credentials: true }),
);
app.use(express.json());

app.get("/health", (req, res) =>
  res.json({ ok: true, service: "samverse-api" }),
);

// Without R2 the uploader writes to backend/uploads; serve those files here so
// local uploads and seeded images resolve instead of 404ing.
if (imageStore.backend() === "local")
  app.use("/uploads", express.static(path.join(__dirname, "../uploads")));

app.use("/user/auth", authRoutes);
app.use("/user", generalLimiter, userRoutes);
app.use("/admin", adminRoutes);
app.use("/products", catalogRoutes);
app.use("/cart", generalLimiter, guestCartRoutes);
app.use(errorHandler);

module.exports = app;
