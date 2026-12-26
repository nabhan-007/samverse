const assert = require("node:assert/strict");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, test } = require("node:test");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");

const User = require("../src/models/userModel");
const OauthCode = require("../src/models/oauthCodeModel");
const RefreshToken = require("../src/models/refreshTokenModel");
const oauthService = require("../src/services/oauthService");
const authService = require("../src/services/authService");

const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const emails = [];
const realFetch = global.fetch;

const stubFetch = (payload) => {
  global.fetch = async () => ({ ok: true, json: async () => payload });
};

const googleProfile = (email, id) => () => ({
  sub: id,
  name: "OAuth User",
  email,
  picture: "https://example.test/photo.jpg",
});

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");
  assert.ok(process.env.JWT_SECRET, "JWT_SECRET is required");
  await mongoose.connect(process.env.MONGO_URI);
  await Promise.all([User.init(), RefreshToken.init(), OauthCode.init()]);
});

after(async () => {
  global.fetch = realFetch;
  const users = await User.find({ email: { $in: emails } }).select("_id");
  await RefreshToken.deleteMany({ user: { $in: users.map((u) => u._id) } });
  await User.deleteMany({ email: { $in: emails } });
  await mongoose.disconnect();
});

test("google sign-in links a local account without replacing its primary provider", async () => {
  const email = `oauth-local-${suffix}@samverse.test`;
  emails.push(email);
  await User.create({
    name: "Local User",
    email,
    phone: null,
    passwordHash: await bcrypt.hash("LocalPass1", 10),
    emailVerified: true,
  });

  stubFetch(googleProfile(email, `google-${suffix}`)());
  await oauthService.signIn("google", "access-token");

  const user = await User.findOne({ email });
  assert.equal(user.provider, "local");
  assert.equal(user.providerId, null);
  assert.equal(user.emailVerified, true);
  assert.deepEqual(
    user.linkedProviders.map((link) => ({ provider: link.provider, providerId: link.providerId })),
    [{ provider: "google", providerId: `google-${suffix}` }],
  );

  const login = await authService.login({ email, password: "LocalPass1" });
  assert.ok(login.token, "password login must keep working for a local account");
});

test("google-primary account links facebook without changing its primary provider", async () => {
  const email = `oauth-google-${suffix}@samverse.test`;
  emails.push(email);

  stubFetch(googleProfile(email, `google2-${suffix}`)());
  await oauthService.signIn("google", "access-token");

  const facebookId = `facebook-${suffix}`;
  stubFetch({
    id: facebookId,
    name: "OAuth User",
    email,
    picture: { data: { url: "https://example.test/fb.jpg" } },
  });
  await oauthService.signIn("facebook", "access-token");

  const user = await User.findOne({ email });
  assert.equal(user.provider, "google");
  assert.equal(user.providerId, `google2-${suffix}`);
  assert.deepEqual(
    user.linkedProviders.map((link) => link.provider).sort(),
    ["facebook", "google"],
  );
  assert.equal(
    user.linkedProviders.find((link) => link.provider === "facebook").providerId,
    facebookId,
  );
});

test("repeat google sign-in does not duplicate the link or the user", async () => {
  const email = `oauth-repeat-${suffix}@samverse.test`;
  emails.push(email);
  const googleId = `google3-${suffix}`;
  stubFetch(googleProfile(email, googleId)());

  await oauthService.signIn("google", "access-token");
  await oauthService.signIn("google", "access-token");
  await oauthService.signIn("google", "access-token");

  assert.equal(await User.countDocuments({ email }), 1);
  const user = await User.findOne({ email });
  assert.equal(user.provider, "google");
  assert.equal(user.providerId, googleId);
  const googleLinks = user.linkedProviders.filter((link) => link.provider === "google");
  assert.equal(googleLinks.length, 1);
  assert.equal(googleLinks[0].providerId, googleId);
});

test("a conflicting provider id for the same email is rejected clearly", async () => {
  const email = `oauth-conflict-${suffix}@samverse.test`;
  emails.push(email);
  await User.create({
    name: "Conflict User",
    email,
    phone: null,
    passwordHash: await bcrypt.hash("ConflictPass1", 10),
    provider: "google",
    providerId: `google-old-${suffix}`,
    linkedProviders: [{ provider: "google", providerId: `google-old-${suffix}` }],
    emailVerified: true,
  });

  stubFetch(googleProfile(email, `google-new-${suffix}`)());
  await assert.rejects(
    () => oauthService.signIn("google", "access-token"),
    /already linked to a different google account/,
  );

  const user = await User.findOne({ email });
  assert.equal(user.providerId, `google-old-${suffix}`);
});
