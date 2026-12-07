const path = require("path");
const express = require("express");
const cors = require("cors");
const authRoutes = require("./routes/authRoutes");
const errorHandler = require("./middlewares/errorMiddleware");
const userRoutes = require("./routes/userRoutes");
const adminRoutes = require("./routes/adminRoutes");
const catalogRoutes = require("./routes/catalogRoutes");
const guestCartRoutes = require("./routes/guestCartRoutes");

const app = express();

app.use(cors());
app.use(express.json());
app.use("/uploads", express.static(path.join(__dirname, "../uploads")));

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
