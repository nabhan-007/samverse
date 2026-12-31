const crypto = require("crypto");
const Otp = require("../models/otpModel");
const mailer = require("../utils/mailer");
const {
  BAD_REQUEST,
  FORBIDDEN,
  GONE,
  NOT_FOUND,
  TOO_MANY_REQUESTS,
} = require("../constants/httpStatus");
const messages = require("../constants/messages");

const TTL_SECONDS = 120;
const COOLDOWN_SECONDS = 60;
const MAX_ATTEMPTS = 5;

const fail = (message, status) => {
  const err = new Error(message);
  err.status = status;
  throw err;
};

const hashCode = (code) =>
  crypto.createHash("sha256").update(String(code ?? "")).digest("hex");

const matchesCode = (storedHash, code) => {
  if (typeof storedHash !== "string" || !/^[0-9a-f]{64}$/i.test(storedHash))
    return false;
  const expected = Buffer.from(storedHash, "hex");
  const actual = Buffer.from(hashCode(code), "hex");
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
};

const issue = async ({ email, purpose = "signup", payload = {}, awaitMail = true }) => {
  const existing = await Otp.findOne({ email, purpose });
  // A new code resets the attempt counter, so a resend loop would hand out
  // endless guesses. One code per minute is enough for a real person.
  if (
    existing &&
    existing.expiresAt.getTime() - Date.now() > (TTL_SECONDS - COOLDOWN_SECONDS) * 1000
  ) {
    fail(messages.otp.resendWait, TOO_MANY_REQUESTS);
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const hash = hashCode(code);

  await Otp.findOneAndUpdate(
    { email, purpose },
    {
      $set: {
        codeHash: hash,
        payload,
        attempts: 0,
        expiresAt: new Date(Date.now() + TTL_SECONDS * 1000),
      },
      $unset: { code: "" },
    },
    // strict:false lets $unset remove a plaintext code written before hashing.
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true, strict: false },
  );

  // Password reset sends the mail in the background so response timing does
  // not reveal whether an account exists; other flows still await delivery.
  const sending = mailer.sendOtpMail(email, code, purpose);
  if (awaitMail) await sending;
  else
    sending.catch(async (err) => {
      console.error("OTP mail failed:", err.message);
      // Drop this attempt's row so the user can retry without waiting out the
      // cooldown for a code they never received.
      await Otp.deleteOne({ email, purpose, codeHash: hash }).catch(() => {});
    });
  return { email, expiresIn: TTL_SECONDS };
};

const resend = async ({ email, purpose = "signup" }) => {
  const existing = await Otp.findOne({ email, purpose });
  if (!existing) fail(messages.otp.nothingToResend, NOT_FOUND);
  return issue({ email, purpose, payload: existing.payload });
};

const verify = async ({
  email,
  purpose = "signup",
  code,
  consume = true,
  filter = {},
  ownerId,
}) => {
  const otp = await Otp.findOne({ email, purpose });
  if (!otp) fail(messages.otp.noActiveCode, BAD_REQUEST);
  if (ownerId !== undefined && String(otp.payload?.userId) !== String(ownerId))
    fail(messages.user.codeOtherAccount, FORBIDDEN);
  if (Object.keys(filter).length && !(await Otp.exists({ _id: otp._id, ...filter })))
    fail(messages.otp.noActiveCode, BAD_REQUEST);

  if (otp.expiresAt.getTime() < Date.now()) {
    fail(messages.otp.codeExpired, GONE);
  }

  if (otp.attempts >= MAX_ATTEMPTS) {
    fail(messages.otp.tooManyWrongAttempts, TOO_MANY_REQUESTS);
  }

  const storedHash = otp.codeHash;
  if (!matchesCode(storedHash, code)) {
    const updated = await Otp.findOneAndUpdate(
      { _id: otp._id, attempts: { $lt: MAX_ATTEMPTS } },
      { $inc: { attempts: 1 } },
      { returnDocument: "after" },
    );
    if (!updated) fail(messages.otp.tooManyWrongAttempts, TOO_MANY_REQUESTS);
    const left = MAX_ATTEMPTS - updated.attempts;
    fail(messages.otp.invalidCode(left), BAD_REQUEST);
  }

  // consume: false is the "verify now, use later" check that lets the UI reveal
  // the next step without burning the code before the real action runs.
  if (consume) {
    // A single atomic delete means two concurrent verifies cannot both win.
    const claimed = await Otp.findOneAndDelete({
      _id: otp._id,
      codeHash: storedHash,
      expiresAt: { $gt: new Date() },
      attempts: { $lt: MAX_ATTEMPTS },
    });
    if (!claimed) {
      const latest = await Otp.findById(otp._id).select("attempts").lean();
      if (latest && latest.attempts >= MAX_ATTEMPTS)
        fail(messages.otp.tooManyWrongAttempts, TOO_MANY_REQUESTS);
      fail(messages.otp.noActiveCode, BAD_REQUEST);
    }
  }
  return otp.payload;
};

module.exports = { issue, resend, verify, TTL_SECONDS, MAX_ATTEMPTS };
