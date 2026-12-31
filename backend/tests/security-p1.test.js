const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, test } = require("node:test");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");

const app = require("../src/app");
const Otp = require("../src/models/otpModel");
const RefreshToken = require("../src/models/refreshTokenModel");
const User = require("../src/models/userModel");
const mailer = require("../src/utils/mailer");
const otpService = require("../src/services/otpService");
const tokenService = require("../src/services/tokenService");
const { signToken } = require("../src/utils/token");
const messages = require("../src/constants/messages");

const suffix = `${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`.toLowerCase();
const emails = [];
const userIds = [];
let sequence = 0;
let server;
let baseUrl;

const nextId = (label) => {
  sequence += 1;
  const email = `p1-${label}-${suffix}-${sequence}@samverse.test`;
  emails.push(email);
  return email;
};

const makeUser = async (label, password = "OldPass1") => {
  const email = nextId(label);
  const user = await User.create({
    name: "P1 Security User",
    email,
    phone: null,
    passwordHash: await bcrypt.hash(password, 4),
    emailVerified: true,
  });
  userIds.push(user._id);
  return user;
};

const request = async (pathname, { method = "GET", token, cookie, body } = {}) => {
  const response = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await response.json().catch(() => ({}));
  return { status: response.status, json };
};

const captureMail = (t) => {
  const sent = { otp: [], changed: [] };
  t.mock.method(mailer, "sendOtpMail", async (to, code, purpose) => {
    sent.otp.push({ to, code, purpose });
  });
  t.mock.method(mailer, "sendEmailChangedMail", async (to, newEmail) => {
    sent.changed.push({ to, newEmail });
  });
  return sent;
};

const lastCode = (sent, to) => {
  const hit = [...sent.otp].reverse().find((mail) => mail.to === to);
  assert.ok(hit, `expected an OTP mail to ${to}`);
  return hit.code;
};

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");
  await mongoose.connect(process.env.MONGO_URI);
  await Promise.all([Otp.init(), User.init(), RefreshToken.init()]);
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
  if (mongoose.connection.readyState !== 0) {
    await Promise.allSettled([
      Otp.deleteMany({ email: { $in: emails } }),
      RefreshToken.deleteMany({ user: { $in: userIds } }),
      User.deleteMany({ _id: { $in: userIds } }),
    ]);
  }
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});

test("OTP stores only a SHA-256 hash and two concurrent verifies let one win", async (t) => {
  const sent = captureMail(t);
  const email = nextId("otp-race");
  await Otp.collection.insertOne({
    email,
    purpose: "signup",
    code: "123456",
    payload: {},
    attempts: 0,
    expiresAt: new Date(Date.now() + 30000),
  });
  await otpService.issue({ email, purpose: "signup", payload: { email } });
  const code = lastCode(sent, email);

  const stored = await Otp.findOne({ email, purpose: "signup" }).lean();
  assert.equal(stored.codeHash, crypto.createHash("sha256").update(code).digest("hex"));
  assert.equal(stored.code, undefined);
  assert.ok(!Object.values(stored).some((value) => value === code));

  const results = await Promise.allSettled([
    otpService.verify({ email, purpose: "signup", code }),
    otpService.verify({ email, purpose: "signup", code }),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  const failed = results.find((result) => result.status === "rejected");
  assert.ok(failed);
  assert.equal(failed.reason.status, 400);
  assert.equal(failed.reason.message, messages.otp.noActiveCode);
  assert.equal(await Otp.exists({ email, purpose: "signup" }), null);
});

test("OTP wrong attempts increment atomically, cap at five, then reject", async (t) => {
  const sent = captureMail(t);
  const email = nextId("otp-cap");
  await otpService.issue({ email, purpose: "reset", payload: { email } });
  const code = lastCode(sent, email);
  const wrong = String((Number(code) % 999999) + 1).padStart(6, "0");

  for (let attempt = 1; attempt <= 4; attempt += 1) {
    await assert.rejects(
      () => otpService.verify({ email, purpose: "reset", code: wrong }),
      (err) => err.status === 400 && err.message === messages.otp.invalidCode(5 - attempt),
    );
  }
  await assert.rejects(
    () => otpService.verify({ email, purpose: "reset", code: wrong }),
    (err) => err.status === 400 && err.message === messages.otp.invalidCode(0),
  );
  assert.equal((await Otp.findOne({ email, purpose: "reset" })).attempts, 5);

  await assert.rejects(
    () => otpService.verify({ email, purpose: "reset", code }),
    (err) => err.status === 429 && err.message === messages.otp.tooManyWrongAttempts,
  );
  assert.ok(await Otp.exists({ email, purpose: "reset" }));

  const second = nextId("otp-atomic");
  await otpService.issue({ email: second, purpose: "reset", payload: { email: second } });
  const secondCode = lastCode(sent, second);
  const secondWrong = String((Number(secondCode) % 999999) + 1).padStart(6, "0");
  const results = await Promise.allSettled([
    otpService.verify({ email: second, purpose: "reset", code: secondWrong }),
    otpService.verify({ email: second, purpose: "reset", code: secondWrong }),
  ]);
  assert.ok(results.every((result) => result.status === "rejected"));
  assert.equal((await Otp.findOne({ email: second, purpose: "reset" })).attempts, 2);
});

test("email change requires the password, is scoped to its owner, notifies the old email and ends other sessions", async (t) => {
  const sent = captureMail(t);
  const user = await makeUser("change");
  const other = await makeUser("other");
  const oldEmail = user.email;
  const newEmail = nextId("new-email");
  const token = signToken(user);
  const otherToken = signToken(other);

  let response = await request("/user/email-change", {
    method: "POST",
    token,
    body: { email: newEmail },
  });
  assert.equal(response.status, 400, JSON.stringify(response.json));
  assert.equal(response.json.errors.currentPassword, messages.validation.currentPasswordRequired);

  response = await request("/user/email-change", {
    method: "POST",
    token,
    body: { email: newEmail, currentPassword: "WrongPass1" },
  });
  assert.equal(response.status, 401, JSON.stringify(response.json));
  assert.equal(response.json.message, messages.user.wrongPassword);
  assert.equal(await Otp.exists({ email: newEmail, purpose: "email-change" }), null);

  response = await request("/user/email-change", {
    method: "POST",
    token,
    body: { email: newEmail, currentPassword: "OldPass1" },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  const code = lastCode(sent, newEmail);
  const stored = await Otp.findOne({ email: newEmail, purpose: "email-change" }).lean();
  assert.equal(stored.codeHash, crypto.createHash("sha256").update(code).digest("hex"));
  assert.equal(stored.payload.userId, String(user._id));

  response = await request("/user/email-change/verify", {
    method: "POST",
    token: otherToken,
    body: { email: newEmail, code, currentPassword: "OldPass1" },
  });
  assert.equal(response.status, 403, JSON.stringify(response.json));
  assert.equal(response.json.message, messages.user.codeOtherAccount);
  assert.ok(await Otp.exists({ email: newEmail, purpose: "email-change" }));
  assert.equal((await User.findById(user._id)).email, oldEmail);

  response = await request("/user/email-change/verify", {
    method: "POST",
    token,
    body: { email: newEmail, code, currentPassword: "WrongPass1" },
  });
  assert.equal(response.status, 401, JSON.stringify(response.json));
  assert.equal(response.json.message, messages.user.wrongPassword);
  assert.ok(await Otp.exists({ email: newEmail, purpose: "email-change" }));

  const otherSession = await tokenService.issue(user);
  const currentSession = await tokenService.issue(user);
  response = await request("/user/email-change/verify", {
    method: "POST",
    token,
    cookie: `refreshToken=${encodeURIComponent(currentSession.refreshToken)}`,
    body: { email: newEmail, code, currentPassword: "OldPass1" },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.data.email, newEmail);

  const updated = await User.findById(user._id).select("email emailVerified");
  assert.equal(updated.email, newEmail);
  assert.equal(updated.emailVerified, true);
  assert.equal(await Otp.exists({ email: newEmail, purpose: "email-change" }), null);
  assert.deepEqual(sent.changed, [{ to: oldEmail, newEmail }]);

  await assert.rejects(
    () => tokenService.rotate(otherSession.refreshToken),
    (err) => err.status === 401,
  );
  const rotated = await tokenService.rotate(currentSession.refreshToken);
  assert.ok(rotated.token, "the current device must stay signed in");
  emails.push(newEmail); // clean the OTP row even though it was consumed
});

test("email change without a current refresh cookie revokes every session", async (t) => {
  const sent = captureMail(t);
  const user = await makeUser("revoke-all");
  const token = signToken(user);
  const newEmail = nextId("revoke-new");
  const first = await tokenService.issue(user);
  const second = await tokenService.issue(user);

  let response = await request("/user/email-change", {
    method: "POST",
    token,
    body: { email: newEmail, currentPassword: "OldPass1" },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  const code = lastCode(sent, newEmail);
  response = await request("/user/email-change/verify", {
    method: "POST",
    token,
    body: { email: newEmail, code, currentPassword: "OldPass1" },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  await assert.rejects(
    () => tokenService.rotate(first.refreshToken),
    (err) => err.status === 401,
  );
  await assert.rejects(
    () => tokenService.rotate(second.refreshToken),
    (err) => err.status === 401,
  );
});

test("email change verify refuses OAuth accounts with the password guidance message", async () => {
  const user = await User.create({
    name: "P1 OAuth User",
    email: nextId("oauth-change"),
    phone: null,
    passwordHash: await bcrypt.hash("OAuthPass1", 4),
    provider: "google",
    providerId: `google-${suffix}`,
    emailVerified: true,
  });
  userIds.push(user._id);
  const token = signToken(user);
  const newEmail = nextId("oauth-new");

  const response = await request("/user/email-change/verify", {
    method: "POST",
    token,
    body: { email: newEmail, code: "123456", currentPassword: "OAuthPass1" },
  });
  assert.equal(response.status, 400, JSON.stringify(response.json));
  assert.equal(response.json.message, messages.user.oauthPassword("google"));
});

test("email change trims and lowercases the new address before saving", async (t) => {
  const sent = captureMail(t);
  const user = await makeUser("normalize");
  const oldEmail = user.email;
  const newEmail = nextId("normalized");
  const padded = `  ${newEmail.toUpperCase()}  `;
  const token = signToken(user);

  let response = await request("/user/email-change", {
    method: "POST",
    token,
    body: { email: padded, currentPassword: "OldPass1" },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  const code = lastCode(sent, newEmail);
  assert.ok(await Otp.exists({ email: newEmail, purpose: "email-change" }));

  response = await request("/user/email-change/verify", {
    method: "POST",
    token,
    body: { email: padded, code, currentPassword: "OldPass1" },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.data.email, newEmail);
  assert.equal((await User.findById(user._id)).email, newEmail);
  assert.deepEqual(sent.changed, [{ to: oldEmail, newEmail }]);
  emails.push(newEmail);
});

test("email change rejects a non-string email as a validation error", async () => {
  const user = await makeUser("nonstring");
  const token = signToken(user);

  const response = await request("/user/email-change", {
    method: "POST",
    token,
    body: { email: 12345, currentPassword: "OldPass1" },
  });
  assert.equal(response.status, 400, JSON.stringify(response.json));
  assert.equal(response.json.errors.email, messages.validation.emailInvalid);
});

test("OTP issue enforces the 60-second cooldown and resend still requires an existing code", async (t) => {
  captureMail(t);
  const email = nextId("otp-cooldown");
  const cooldown = (err) =>
    err.status === 429 && err.message === messages.otp.resendWait;

  await otpService.issue({ email, purpose: "signup", payload: { email } });
  await assert.rejects(
    () => otpService.issue({ email, purpose: "signup", payload: { email } }),
    cooldown,
  );
  await assert.rejects(
    () => otpService.resend({ email, purpose: "signup" }),
    cooldown,
  );

  // A different purpose has its own row and its own cooldown.
  await otpService.issue({ email, purpose: "reset", payload: { email } });

  // Backdating expiresAt past the first minute clears the cooldown.
  await Otp.updateOne(
    { email, purpose: "signup" },
    { $set: { expiresAt: new Date(Date.now() + 30_000) } },
  );
  await otpService.resend({ email, purpose: "signup" });

  await assert.rejects(
    () => otpService.resend({ email: nextId("otp-missing"), purpose: "signup" }),
    (err) => err.status === 404 && err.message === messages.otp.nothingToResend,
  );
});

test("forgot password does not reveal whether an email is registered", async (t) => {
  const sent = captureMail(t);
  const known = await makeUser("enum-known");
  const unknown = nextId("enum-unknown");

  const knownFirst = await request("/user/auth/forgotpassword", {
    method: "POST",
    body: { email: known.email },
  });
  assert.equal(knownFirst.status, 200, JSON.stringify(knownFirst.json));
  assert.equal(sent.otp.length, 1);
  assert.equal(sent.otp[0].to, known.email);

  const unknownFirst = await request("/user/auth/forgotpassword", {
    method: "POST",
    body: { email: unknown },
  });
  assert.equal(unknownFirst.status, 200, JSON.stringify(unknownFirst.json));
  assert.deepEqual(unknownFirst.json, {
    success: true,
    message: messages.auth.resetCodeSent,
    data: { email: unknown, expiresIn: otpService.TTL_SECONDS },
  });
  assert.deepEqual(
    Object.keys(unknownFirst.json.data).sort(),
    Object.keys(knownFirst.json.data).sort(),
  );
  assert.equal(unknownFirst.json.message, knownFirst.json.message);
  assert.equal(await Otp.exists({ email: unknown }), null);
  assert.equal(sent.otp.length, 1);

  const beforeSecond = await Otp.findOne({ email: known.email, purpose: "reset" }).lean();
  const knownSecond = await request("/user/auth/forgotpassword", {
    method: "POST",
    body: { email: known.email },
  });
  assert.equal(knownSecond.status, 200, JSON.stringify(knownSecond.json));
  assert.deepEqual(knownSecond.json, {
    success: true,
    message: messages.auth.resetCodeSent,
    data: { email: known.email, expiresIn: otpService.TTL_SECONDS },
  });
  const afterSecond = await Otp.findOne({ email: known.email, purpose: "reset" }).lean();
  assert.equal(String(afterSecond._id), String(beforeSecond._id));
  assert.equal(afterSecond.codeHash, beforeSecond.codeHash);
  assert.equal(sent.otp.length, 1);
});

test("forgot password responds without waiting for mail delivery", async (t) => {
  const user = await makeUser("mail-async");
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  let started = false;
  let finished = false;
  t.mock.method(mailer, "sendOtpMail", async () => {
    started = true;
    await gate;
    finished = true;
  });

  const response = await request("/user/auth/forgotpassword", {
    method: "POST",
    body: { email: user.email },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(started, true);
  assert.equal(finished, false, "response must not wait for SMTP");
  release();
  await gate;
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(finished, true);
});

test("forgot password hides background mail failures", async (t) => {
  const user = await makeUser("mail-fail");
  const logged = [];
  t.mock.method(console, "error", (...args) => logged.push(args.join(" ")));
  t.mock.method(mailer, "sendOtpMail", async () => {
    throw new Error("smtp down");
  });

  const response = await request("/user/auth/forgotpassword", {
    method: "POST",
    body: { email: user.email },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(
    logged.some((line) => line.includes("OTP mail failed") && line.includes("smtp down")),
    "the failed mail is logged instead of surfacing as an unhandled rejection",
  );
  // The cleanup delete is fire-and-forget inside the catch; wait for it.
  let remaining = await Otp.exists({ email: user.email, purpose: "reset" });
  for (let attempt = 0; attempt < 100 && remaining; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 20));
    remaining = await Otp.exists({ email: user.email, purpose: "reset" });
  }
  assert.equal(
    remaining,
    null,
    "the undelivered code is removed so a retry is not stuck behind cooldown",
  );
});

test("register, forgot password and email change all enforce the OTP cooldown", async (t) => {
  const sent = captureMail(t);

  const registerEmail = nextId("register-cooldown");
  const registerBody = {
    name: "Cooldown User",
    email: registerEmail,
    phone: "9876543210",
    password: "OldPass1",
    confirmPassword: "OldPass1",
  };
  let response = await request("/user/auth/register", {
    method: "POST",
    body: registerBody,
  });
  assert.equal(response.status, 201, JSON.stringify(response.json));
  response = await request("/user/auth/register", {
    method: "POST",
    body: registerBody,
  });
  assert.equal(response.status, 429, JSON.stringify(response.json));
  assert.equal(response.json.message, messages.otp.resendWait);
  await Otp.updateOne(
    { email: registerEmail, purpose: "signup" },
    { $set: { expiresAt: new Date(Date.now() + 30_000) } },
  );
  response = await request("/user/auth/register", {
    method: "POST",
    body: registerBody,
  });
  assert.equal(response.status, 201, JSON.stringify(response.json));

  const resetUser = await makeUser("reset-cooldown");
  response = await request("/user/auth/forgotpassword", {
    method: "POST",
    body: { email: resetUser.email },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  const resetOtp = await Otp.findOne({ email: resetUser.email, purpose: "reset" }).lean();
  response = await request("/user/auth/forgotpassword", {
    method: "POST",
    body: { email: resetUser.email },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.deepEqual(response.json, {
    success: true,
    message: messages.auth.resetCodeSent,
    data: { email: resetUser.email, expiresIn: otpService.TTL_SECONDS },
  });
  assert.equal(sent.otp.filter((mail) => mail.to === resetUser.email).length, 1);
  const resetOtpAfter = await Otp.findOne({ email: resetUser.email, purpose: "reset" }).lean();
  assert.equal(String(resetOtpAfter._id), String(resetOtp._id));
  assert.equal(resetOtpAfter.codeHash, resetOtp.codeHash);
  await Otp.updateOne(
    { email: resetUser.email, purpose: "reset" },
    { $set: { expiresAt: new Date(Date.now() + 30_000) } },
  );
  response = await request("/user/auth/forgotpassword", {
    method: "POST",
    body: { email: resetUser.email },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(sent.otp.filter((mail) => mail.to === resetUser.email).length, 2);

  const changeUser = await makeUser("change-cooldown");
  const token = signToken(changeUser);
  const newEmail = nextId("change-cooldown-new");
  const changeBody = { email: newEmail, currentPassword: "OldPass1" };
  response = await request("/user/email-change", {
    method: "POST",
    token,
    body: changeBody,
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  response = await request("/user/email-change", {
    method: "POST",
    token,
    body: changeBody,
  });
  assert.equal(response.status, 429, JSON.stringify(response.json));
  assert.equal(response.json.message, messages.otp.resendWait);
  await Otp.updateOne(
    { email: newEmail, purpose: "email-change" },
    { $set: { expiresAt: new Date(Date.now() + 30_000) } },
  );
  response = await request("/user/email-change", {
    method: "POST",
    token,
    body: changeBody,
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
});
