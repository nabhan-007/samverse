const assert = require("node:assert/strict");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const { test } = require("node:test");

const serverPath = path.join(__dirname, "..", "src", "server.js");
const productionKeys = [
  "FRONTEND_URL",
  "SMTP_HOST",
  "SMTP_USER",
  "SMTP_PASS",
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET",
  "R2_PUBLIC_URL",
];

test("production boot fails listing missing env names before connecting", () => {
  const env = { ...process.env, NODE_ENV: "production" };
  for (const key of productionKeys) delete env[key];
  env.MONGO_URI = "mongodb://127.0.0.1:1/never-connected";
  env.JWT_SECRET = "unique-boot-secret-value";

  // cwd outside backend/ so dotenv does not load a real .env file.
  const result = spawnSync(process.execPath, [serverPath], {
    cwd: os.tmpdir(),
    env,
    encoding: "utf8",
    timeout: 15000,
  });

  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /Startup failed: missing /);
  assert.match(result.stderr, /FRONTEND_URL/);
  assert.match(result.stderr, /SMTP_HOST/);
  assert.match(result.stderr, /R2_PUBLIC_URL/);
  assert.equal(result.stderr.includes("unique-boot-secret-value"), false);
  assert.equal(
    result.stderr.includes("MONGO_URI"),
    false,
    "provided values must not be listed as missing",
  );
  assert.equal(result.stderr.includes("JWT_SECRET"), false);
});
