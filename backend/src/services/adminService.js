const fs = require("fs");
const path = require("path");
const User = require("../models/userModel");
const Address = require("../models/addressModel");

const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const listUsers = async ({
  search = "",
  page = 1,
  limit = 10,
  sort = "latest",
} = {}) => {
  const filter = { role: "user" };
  const term = String(search ?? "").trim();

  if (term) {
    const rx = new RegExp(escapeRx(term), "i");
    filter.$or = [{ name: rx }, { email: rx }, { phone: rx }];
  }

  const sortMap = {
    latest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    name: { name: 1 },
  };
  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Math.max(Number(limit) || 10, 1), 50);

  const [users, total] = await Promise.all([
    User.find(filter)
      .select("name email phone isBlocked createdAt avatar")
      .sort(sortMap[sort] || sortMap.latest)
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    User.countDocuments(filter),
  ]);

  return {
    users,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum),
    },
  };
};

const setBlocked = async (id, isBlocked) => {
  const user = await User.findOne({ _id: id, role: "user" });
  if (!user) {
    const err = new Error("User not found");
    err.status = 404;
    throw err;
  }
  user.isBlocked = isBlocked;
  await user.save();
  return { id: user._id, isBlocked: user.isBlocked };
};

const deleteUser = async (id) => {
  const user = await User.findOneAndDelete({ _id: id, role: "user" });
  if (!user) {
    const err = new Error("User not found");
    err.status = 404;
    throw err;
  }

  // the account is gone, so its addresses and uploaded photo must go too
  await Address.deleteMany({ userId: user._id });
  const file = user.avatar?.publicId;
  if (file) {
    const target = path.join(__dirname, "../../uploads/avatars", file);
    fs.promises.unlink(target).catch(() => {});
  }

  return { id: user._id };
};

module.exports = { listUsers, setBlocked, deleteUser };
