const User = require("../models/userModel");
const Address = require("../models/addressModel");
const Order = require("../models/orderModel");
const Cart = require("../models/cartModel");
const RefreshToken = require("../models/refreshTokenModel");
const { normalizePhone } = require("../utils/phone");
const imageStore = require("../utils/imageStore");

const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// everything the admin screens may see, and nothing more (no passwordHash)
const adminUser = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  provider: user.provider,
  emailVerified: user.emailVerified,
  avatar: user.avatar,
  isBlocked: user.isBlocked,
  createdAt: user.createdAt,
});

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

const getUser = async (id) => {
  const user = await User.findOne({ _id: id, role: "user" }).select(
    "name email phone provider emailVerified avatar isBlocked createdAt",
  );
  if (!user) {
    const err = new Error("User not found");
    err.status = 404;
    throw err;
  }

  const addresses = await Address.find({ userId: user._id }).sort({
    isDefault: -1,
    createdAt: -1,
  });

  return { user: adminUser(user), addresses };
};

const updateUser = async (id, { name, phone }) => {
  const user = await User.findOne({ _id: id, role: "user" });
  if (!user) {
    const err = new Error("User not found");
    err.status = 404;
    throw err;
  }

  user.name = name.trim();
  user.phone = phone ? normalizePhone(phone) : null;
  await user.save();

  return adminUser(user);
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
  // Orders are financial records. Deleting the shopper would leave them
  // pointing at nobody, so the admin blocks the account instead.
  if (await Order.exists({ user: id })) {
    const err = new Error(
      "This user has orders. Block the account instead of deleting it.",
    );
    err.status = 409;
    throw err;
  }

  const user = await User.findOneAndDelete({ _id: id, role: "user" });
  if (!user) {
    const err = new Error("User not found");
    err.status = 404;
    throw err;
  }

  // the account is gone, so its addresses, cart, sessions and uploaded photo
  // must go too
  await Address.deleteMany({ userId: user._id });
  await Cart.deleteMany({ user: user._id });
  await RefreshToken.deleteMany({ user: user._id });
  const file = user.avatar?.publicId;
  if (file) await imageStore.remove(file).catch(() => {});

  return { id: user._id };
};

module.exports = { listUsers, getUser, updateUser, setBlocked, deleteUser };
