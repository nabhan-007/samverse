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

const googleProfile = (email, id, overrides = {}) => () => ({
  sub: id,
  name: "OAuth User",
  email,
  email_verified: true,
  picture: "https://example.test/photo.jpg",
  ...overrides,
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

test("google sign-in never silently links a local password account", async () => {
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
  await assert.rejects(
    () => oauthService.signIn("google", "access-token"),
    /already has a password account/i,
  );

  const user = await User.findOne({ email });
  assert.equal(user.provider, "local");
  assert.equal(user.providerId, null);
  assert.equal(user.emailVerified, true);
  assert.deepEqual(user.linkedProviders, []);

  const login = await authService.login({ email, password: "LocalPass1" });
  assert.ok(login.token, "password login must keep working for a local account");
});

test("removed providers are not configured and cannot sign in", async () => {
  assert.equal(oauthService.isConfigured("facebook"), false);
  await assert.rejects(
    () => oauthService.signIn("facebook", "access-token"),
    /not configured/i,
  );
});

const oauthController = require("../src/controllers/oauthController");

test("google start stores a safe relative next path for the callback", () => {
  const savedId = process.env.GOOGLE_CLIENT_ID;
  const savedSecret = process.env.GOOGLE_CLIENT_SECRET;
  process.env.GOOGLE_CLIENT_ID = "test-google-id";
  process.env.GOOGLE_CLIENT_SECRET = "test-google-secret";
  try {
    const runStart = (next) => {
      const cookies = {};
      const res = {
        cookie: (key, value) => {
          cookies[key] = value;
        },
        clearCookie: (key) => {
          delete cookies[key];
        },
        redirect: () => {},
      };
      oauthController.start("google")({ query: { next } }, res);
      return cookies;
    };

    assert.equal(runStart("/checkout").oauth_next, "/checkout");
    assert.equal(runStart("//evil.example").oauth_next, undefined);
    assert.equal(runStart("/admin/users").oauth_next, undefined);
    assert.equal(runStart("https://evil.example").oauth_next, undefined);
  } finally {
    if (savedId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = savedId;
    if (savedSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
    else process.env.GOOGLE_CLIENT_SECRET = savedSecret;
  }
});

test("google callback carries next into the frontend redirect", async () => {
  const runCallback = async (cookie) => {
    let location = "";
    const res = {
      clearCookie: () => {},
      redirect: (url) => {
        location = url;
      },
    };
    await oauthController.callback("google")(
      { query: {}, headers: { cookie } },
      res,
    );
    return location;
  };

  const safe = await runCallback("oauth_next=%2Fcheckout");
  assert.ok(safe.includes("/auth/callback?error="));
  assert.ok(safe.endsWith("&next=%2Fcheckout"));

  const unsafe = await runCallback("oauth_next=%2F%2Fevil.example");
  assert.ok(unsafe.includes("/auth/callback?error="));
  assert.ok(!unsafe.includes("next="));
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

test("google accounts without a verified email are rejected", async () => {
  const email = `oauth-unverified-${suffix}@samverse.test`;
  emails.push(email);
  stubFetch(googleProfile(email, `google-unverified-${suffix}`, { email_verified: false })());
  await assert.rejects(
    () => oauthService.signIn("google", "access-token"),
    /not verified/i,
  );
  assert.equal(await User.exists({ email }), null);

  stubFetch({
    sub: `google-missing-flag-${suffix}`,
    name: "No Flag",
    email: `oauth-noflag-${suffix}@samverse.test`,
    picture: "https://example.test/photo.jpg",
  });
  await assert.rejects(
    () => oauthService.signIn("google", "access-token"),
    /not verified/i,
  );
});

test("a provider profile with a blank account id is rejected", async () => {
  const email = `oauth-noid-${suffix}@samverse.test`;
  emails.push(email);
  stubFetch(googleProfile(email, "   ")());
  await assert.rejects(
    () => oauthService.signIn("google", "access-token"),
    /did not return an account id/i,
  );
  assert.equal(await User.exists({ email }), null);
});

test("OAuth sign-in is blocked for admin accounts and never links them", async () => {
  const email = `oauth-admin-${suffix}@samverse.test`;
  emails.push(email);
  await User.create({
    name: "Admin User",
    email,
    phone: null,
    passwordHash: await bcrypt.hash("AdminPass1", 10),
    role: "admin",
    emailVerified: true,
  });

  stubFetch(googleProfile(email, `google-admin-${suffix}`)());
  await assert.rejects(
    () => oauthService.signIn("google", "access-token"),
    /Admin accounts must sign in/i,
  );

  const user = await User.findOne({ email });
  assert.equal(user.role, "admin");
  assert.equal(user.provider, "local");
  assert.deepEqual(user.linkedProviders, []);
});
