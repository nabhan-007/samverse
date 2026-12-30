const assert = require("node:assert/strict");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, test } = require("node:test");
const mongoose = require("mongoose");

const Offer = require("../src/models/offerModel");
const offerService = require("../src/services/offerService");
const { parseExpiresAt } = require("../src/validators/couponValidator");

const createdOfferIds = [];
const previousTz = process.env.REPORT_TZ;

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");
  delete process.env.REPORT_TZ;
  await mongoose.connect(process.env.MONGO_URI);
});

after(async () => {
  if (createdOfferIds.length) await Offer.deleteMany({ _id: { $in: createdOfferIds } });
  if (previousTz === undefined) delete process.env.REPORT_TZ;
  else process.env.REPORT_TZ = previousTz;
  await mongoose.disconnect();
});

test("coupon date-only expiry resolves to IST end-of-day regardless of host TZ", () => {
  assert.equal(parseExpiresAt("2026-12-31").toISOString(), "2026-12-31T18:29:59.999Z");
  assert.equal(parseExpiresAt("2026-01-01").toISOString(), "2026-01-01T18:29:59.999Z");
  assert.equal(parseExpiresAt("2026-12-31T10:30:00.000Z").toISOString(), "2026-12-31T10:30:00.000Z");
  assert.equal(parseExpiresAt("not-a-date"), null);
});

test("offer date-only live window resolves to IST day boundaries", async () => {
  const created = await offerService.create({
    scope: "referral",
    title: "TZ Boundary Offer",
    value: 50,
    startsAt: "2026-12-01",
    endsAt: "2026-12-31",
  });
  createdOfferIds.push(created._id);
  assert.equal(created.startsAt.toISOString(), "2026-11-30T18:30:00.000Z");
  assert.equal(created.endsAt.toISOString(), "2026-12-31T18:29:59.999Z");
});

test("REPORT_TZ overrides the storefront day boundaries", async () => {
  const previous = process.env.REPORT_TZ;
  process.env.REPORT_TZ = "UTC";
  try {
    assert.equal(parseExpiresAt("2026-12-31").toISOString(), "2026-12-31T23:59:59.999Z");
    const created = await offerService.create({
      scope: "referral",
      title: "UTC Boundary Offer",
      value: 50,
      startsAt: "2026-12-01",
      endsAt: "2026-12-31",
    });
    createdOfferIds.push(created._id);
    assert.equal(created.startsAt.toISOString(), "2026-12-01T00:00:00.000Z");
    assert.equal(created.endsAt.toISOString(), "2026-12-31T23:59:59.999Z");
  } finally {
    if (previous === undefined) delete process.env.REPORT_TZ;
    else process.env.REPORT_TZ = previous;
  }
  assert.equal(parseExpiresAt("2026-12-31").toISOString(), "2026-12-31T18:29:59.999Z");
});
