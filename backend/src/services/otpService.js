const crypto = require("crypto");
const Otp = require("../models/otpModel");
const { sendOtpMail } = require("../utils/mailer");
const {
  BAD_REQUEST,
  GONE,
  NOT_FOUND,
  TOO_MANY_REQUESTS,
} = require("../constants/httpStatus");
const messages = require("../constants/messages");

const TTL_SECONDS = 120;
const MAX_ATTEMPTS = 5;

const fail = (message, status) => {
  const err = new Error(message);
  err.status = status;
  throw err;
};

const issue = async ({ email, purpose = "signup", payload = {} }) => {
  const code = String(crypto.randomInt(100000, 1000000));

  await Otp.findOneAndUpdate(
    { email, purpose },
    {
      code,
      payload,
      attempts: 0,
      expiresAt: new Date(Date.now() + TTL_SECONDS * 1000),
    },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
  );

  await sendOtpMail(email, code, purpose);
  return { email, expiresIn: TTL_SECONDS };
};

const resend = async ({ email, purpose = "signup" }) => {
  const existing = await Otp.findOne({ email, purpose });
  if (!existing) fail(messages.otp.nothingToResend, NOT_FOUND);
  // A new code resets the attempt counter, so a resend loop would hand out
  // endless guesses. One code per minute is enough for a real person.
  if (existing.expiresAt.getTime() - Date.now() > 60_000) {
    fail(messages.otp.resendWait, TOO_MANY_REQUESTS);
  }
  return issue({ email, purpose, payload: existing.payload });
};

const verify = async ({ email, purpose = "signup", code, consume = true }) => {
  const otp = await Otp.findOne({ email, purpose });
  if (!otp) fail(messages.otp.noActiveCode, BAD_REQUEST);

  if (otp.expiresAt.getTime() < Date.now()) {
    fail(messages.otp.codeExpired, GONE);
  }

  if (otp.attempts >= MAX_ATTEMPTS) {
    fail(messages.otp.tooManyWrongAttempts, TOO_MANY_REQUESTS);
  }

  if (otp.code !== code) {
    otp.attempts += 1;
    await otp.save();
    const left = MAX_ATTEMPTS - otp.attempts;
    fail(messages.otp.invalidCode(left), BAD_REQUEST);
  }

  // consume: false is the "verify now, use later" check that lets the UI reveal
  // the next step without burning the code before the real action runs.
  if (consume) await Otp.deleteOne({ _id: otp._id });
  return otp.payload;
};

module.exports = { issue, resend, verify, TTL_SECONDS, MAX_ATTEMPTS };
