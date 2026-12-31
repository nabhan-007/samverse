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
const { parseTrustProxy } = require("./utils/trustProxy");

const app = express();

// A proxy deployment sets TRUST_PROXY to its hop count (for example 1 behind
// one tunnel). Without that, X-Forwarded-For stays untrusted so callers cannot
// forge limiter keys.
app.set("trust proxy", parseTrustProxy(process.env.TRUST_PROXY).hops);
app.use(helmet());

// Cookies need credentials, so the allowed origins are explicit. The SPA talks
// to /api on its own origin; this list covers direct calls from the dev server
// (development only) and from the public origin.
const webOrigins = [
  process.env.FRONTEND_URL,
  ...(process.env.NODE_ENV === "production" ? [] : ["http://localhost:5173"]),
].filter(Boolean);
app.use(
  cors({
    origin: webOrigins.length ? webOrigins : false,
    credentials: true,
    exposedHeaders: ["Content-Disposition"],
  }),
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
