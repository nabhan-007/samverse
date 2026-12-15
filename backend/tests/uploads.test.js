const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

// The mount only exists when R2 is not configured, and it is decided when the
// app is required. Clearing the keys first makes this file exercise that branch
// instead of the R2 one.
for (const key of [
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET",
  "R2_PUBLIC_URL",
]) {
  delete process.env[key];
}

const { after, before, test } = require("node:test");

const app = require("../src/app");
const imageStore = require("../src/utils/imageStore");

const name = `upload-test-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}.txt`;
const file = path.join(__dirname, "../uploads/products", name);

let server;
let baseUrl;

before(async () => {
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
  await fs.unlink(file).catch(() => {});
});

// Finding 8: without R2 credentials the uploader writes to backend/uploads, so
// the same files must be reachable through the API or every local image 404s.
test("local uploads are served when R2 is not configured", async () => {
  assert.equal(imageStore.backend(), "local");

  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, "samverse upload");

  const response = await fetch(`${baseUrl}/uploads/products/${name}`);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "samverse upload");
});

test("the uploads mount does not serve files outside its folder", async () => {
  const response = await fetch(`${baseUrl}/uploads/..%2f..%2fpackage.json`);
  assert.notEqual(response.status, 200);
  assert.ok(!(await response.text()).includes('"name": "backend"'));
});
