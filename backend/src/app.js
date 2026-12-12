const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const authRoutes = require("./routes/authRoutes");
const errorHandler = require("./middlewares/errorMiddleware");
const userRoutes = require("./routes/userRoutes");
const adminRoutes = require("./routes/adminRoutes");
const catalogRoutes = require("./routes/catalogRoutes");
const guestCartRoutes = require("./routes/guestCartRoutes");

const app = express();

// The tunnel puts one proxy in front of Express, so req.ip is the visitor and
// not the tunnel itself. Rate limits key on that address.
app.set("trust proxy", 1);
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
app.use("/user/auth", authRoutes);
app.use("/user", userRoutes);
app.use("/admin", adminRoutes);
app.use("/products", catalogRoutes);
app.use("/cart", guestCartRoutes);
app.use(errorHandler);

module.exports = app;
