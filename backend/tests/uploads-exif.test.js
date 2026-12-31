const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "test.env") });

const { after, before, test } = require("node:test");
const mongoose = require("mongoose");
const sharp = require("sharp");

const app = require("../src/app");
const User = require("../src/models/userModel");
const imageStore = require("../src/utils/imageStore");
const messages = require("../src/constants/messages");
const { signToken } = require("../src/utils/token");

const suffix = `${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, "").slice(0, 6)}`.toLowerCase();
const userIds = [];
let sequence = 0;
let server;
let baseUrl;

const makeUser = async (label) => {
  const user = await User.create({
    name: "EXIF Test User",
    email: `exif-${label}-${suffix}-${++sequence}@samverse.test`,
    phone: null,
    passwordHash: "x",
    emailVerified: true,
  });
  userIds.push(user._id);
  return user;
};

before(async () => {
  assert.ok(process.env.MONGO_URI, "MONGO_URI is required");
  await mongoose.connect(process.env.MONGO_URI);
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
    await Promise.allSettled([User.deleteMany({ _id: { $in: userIds } })]);
    await mongoose.disconnect();
  }
});

test("uploaded JPEGs are re-encoded without EXIF metadata", async (t) => {
  const user = await makeUser("strip");
  const token = signToken(user);

  const exifJpeg = await sharp({
    create: { width: 16, height: 16, channels: 3, background: { r: 200, g: 100, b: 50 } },
  })
    .withExif({ IFD0: { Artist: "Leak", Copyright: "Leak" } })
    .jpeg()
    .toBuffer();
  assert.ok((await sharp(exifJpeg).metadata()).exif, "fixture must carry EXIF");

  let savedBuffer;
  t.mock.method(imageStore, "save", async ({ buffer }) => {
    savedBuffer = buffer;
    return { url: `/uploads/products/${suffix}.jpg`, publicId: `${suffix}.jpg`, mimetype: "image/jpeg" };
  });

  const form = new FormData();
  form.append("avatar", new Blob([exifJpeg], { type: "image/jpeg" }), "avatar.jpg");
  const response = await fetch(`${baseUrl}/user/profile/avatar`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const json = await response.json().catch(() => ({}));
  assert.equal(response.status, 200, JSON.stringify(json));
  assert.ok(Buffer.isBuffer(savedBuffer), "imageStore.save must receive a buffer");

  const metadata = await sharp(savedBuffer).metadata();
  assert.equal(metadata.format, "jpeg");
  assert.equal(metadata.exif, undefined);
  assert.ok(!savedBuffer.includes(Buffer.from("Leak")), "EXIF text must not survive");
});

test("jpeg magic bytes without a decodable image are rejected", async (t) => {
  const user = await makeUser("undecodable");
  const token = signToken(user);

  let saved = 0;
  t.mock.method(imageStore, "save", async () => {
    saved += 1;
    return { url: `/uploads/products/${suffix}.jpg`, publicId: `${suffix}.jpg`, mimetype: "image/jpeg" };
  });

  const fakeJpeg = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    Buffer.from("fake-jpeg"),
  ]);
  const form = new FormData();
  form.append("avatar", new Blob([fakeJpeg], { type: "image/jpeg" }), "fake.jpg");
  const response = await fetch(`${baseUrl}/user/profile/avatar`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const json = await response.json().catch(() => ({}));
  assert.equal(response.status, 400, JSON.stringify(json));
  assert.equal(json.message, messages.common.imageType);
  assert.equal(saved, 0);
});
