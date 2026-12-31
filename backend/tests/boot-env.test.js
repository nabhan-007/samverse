const assert = require("node:assert/strict");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const { test } = require("node:test");
const { R2_KEYS, resolveStorage } = require("../src/utils/storageDriver");
const {
  DEFAULT_RETURN_WINDOW_DAYS,
  parseReturnWindowDays,
} = require("../src/utils/returnWindow");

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

const r2Env = {
  R2_ACCOUNT_ID: "acct",
  R2_ACCESS_KEY_ID: "key",
  R2_SECRET_ACCESS_KEY: "secret",
  R2_BUCKET: "bucket",
  R2_PUBLIC_URL: "https://cdn.example.test",
};

const bareEnv = (extra = {}) => {
  const env = { ...process.env, ...extra };
  delete env.STORAGE_DRIVER;
  delete env.R2_ACCOUNT_ID;
  delete env.R2_ACCESS_KEY_ID;
  delete env.R2_SECRET_ACCESS_KEY;
  delete env.R2_BUCKET;
  delete env.R2_PUBLIC_URL;
  return { ...env, ...extra };
};

const boot = (env, timeout = 15000) =>
  spawnSync(process.execPath, [serverPath], {
    cwd: os.tmpdir(),
    env,
    encoding: "utf8",
    timeout,
  });

test("resolveStorage: production defaults to r2 and fails with missing keys", () => {
  const prod = bareEnv({ NODE_ENV: "production" });
  assert.deepEqual(resolveStorage(prod), {
    driver: null,
    invalid: "",
    missing: R2_KEYS,
  });
  assert.deepEqual(
    resolveStorage({ ...bareEnv({ NODE_ENV: "production" }), ...r2Env }),
    { driver: "r2", invalid: "", missing: [] },
  );
});

test("resolveStorage: explicit local is allowed in production, other values are invalid", () => {
  assert.deepEqual(
    resolveStorage(bareEnv({ NODE_ENV: "production", STORAGE_DRIVER: "local" })),
    { driver: "local", invalid: "", missing: [] },
  );
  assert.deepEqual(
    resolveStorage(bareEnv({ NODE_ENV: "production", STORAGE_DRIVER: "LOCAL" })),
    { driver: "local", invalid: "", missing: [] },
  );
  assert.deepEqual(
    resolveStorage(bareEnv({ NODE_ENV: "production", STORAGE_DRIVER: "disk" })),
    { driver: null, invalid: "disk", missing: [] },
  );
});

test("resolveStorage: whitespace-only R2 values count as missing", () => {
  const blank = Object.fromEntries(R2_KEYS.map((key) => [key, "   "]));
  assert.deepEqual(
    resolveStorage(bareEnv({ NODE_ENV: "production", ...blank })),
    { driver: null, invalid: "", missing: R2_KEYS },
  );
});

test("resolveStorage: explicit r2 fails fast; dev/test fall back to local only when keys are empty", () => {
  const dev = bareEnv({ NODE_ENV: "development" });
  assert.deepEqual(resolveStorage(dev), { driver: "local", invalid: "", missing: [] });
  assert.deepEqual(resolveStorage({ ...dev, ...r2Env }), {
    driver: "r2",
    invalid: "",
    missing: [],
  });
  assert.deepEqual(resolveStorage({ ...dev, STORAGE_DRIVER: "r2" }), {
    driver: null,
    invalid: "",
    missing: R2_KEYS,
  });
});

test("parseReturnWindowDays: defaults to 7 and rejects non-whole or negative values", () => {
  assert.equal(DEFAULT_RETURN_WINDOW_DAYS, 7);
  assert.deepEqual(parseReturnWindowDays({}), { days: 7, invalid: "" });
  assert.deepEqual(parseReturnWindowDays({ RETURN_WINDOW_DAYS: "" }), { days: 7, invalid: "" });
  assert.deepEqual(parseReturnWindowDays({ RETURN_WINDOW_DAYS: "  " }), { days: 7, invalid: "" });
  assert.deepEqual(parseReturnWindowDays({ RETURN_WINDOW_DAYS: "0" }), { days: 0, invalid: "" });
  assert.deepEqual(parseReturnWindowDays({ RETURN_WINDOW_DAYS: " 14 " }), {
    days: 14,
    invalid: "",
  });
  for (const bad of ["-1", "7.5", "1e2", "0x10", "1.0", "week", "Infinity", "NaN"]) {
    assert.deepEqual(
      parseReturnWindowDays({ RETURN_WINDOW_DAYS: bad }),
      { days: null, invalid: bad.trim() },
      bad,
    );
  }
});

test("production boot fails listing missing env names before connecting", () => {
  const env = { ...process.env, NODE_ENV: "production" };
  for (const key of [...productionKeys, "STORAGE_DRIVER"]) delete env[key];
  env.MONGO_URI = "mongodb://127.0.0.1:1/never-connected";
  env.JWT_SECRET = "unique-boot-secret-value";

  // cwd outside backend/ so dotenv does not load a real .env file.
  const result = boot(env);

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

test("production boot rejects an unknown STORAGE_DRIVER value", () => {
  const env = bareEnv({ NODE_ENV: "production", STORAGE_DRIVER: "s3" });
  env.MONGO_URI = "mongodb://127.0.0.1:1/never-connected";
  env.JWT_SECRET = "unique-boot-secret-value";

  const result = boot(env);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /STORAGE_DRIVER must be r2 or local/);
});

test("production boot rejects an invalid RETURN_WINDOW_DAYS value", () => {
  const env = bareEnv({
    NODE_ENV: "production",
    STORAGE_DRIVER: "local",
    RETURN_WINDOW_DAYS: "7.5",
  });
  env.MONGO_URI = "mongodb://127.0.0.1:1/never-connected";
  env.JWT_SECRET = "unique-boot-secret-value";

  const result = boot(env);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /RETURN_WINDOW_DAYS must be a whole number of days/);
  assert.equal(result.stderr.includes("Startup warning: STORAGE_DRIVER=local"), false);
});

test("production boot rejects an invalid TRUST_PROXY value", () => {
  const env = bareEnv({
    NODE_ENV: "production",
    STORAGE_DRIVER: "local",
    TRUST_PROXY: "true",
  });
  env.MONGO_URI = "mongodb://127.0.0.1:1/never-connected";
  env.JWT_SECRET = "unique-boot-secret-value";

  const result = boot(env);
  assert.equal(result.status, 1, result.stderr);
  assert.match(
    result.stderr,
    /TRUST_PROXY must be 0 \(direct\) or a whole number of proxy hops/,
  );
});

test("production boot accepts STORAGE_DRIVER=local with a warning and no R2 keys", () => {
  const env = bareEnv({ NODE_ENV: "production", STORAGE_DRIVER: "local" });
  env.MONGO_URI = "mongodb://127.0.0.1:1/never-connected";
  env.JWT_SECRET = "unique-boot-secret-value";
  env.FRONTEND_URL = "https://shop.example.test";
  env.SMTP_HOST = "smtp.example.test";
  env.SMTP_USER = "mailer";
  env.SMTP_PASS = "mail-pass";

  const result = boot(env, 5000);
  assert.match(result.stderr, /Startup warning: STORAGE_DRIVER=local/);
  assert.equal(result.stderr.includes("Startup failed: missing"), false, result.stderr);
  assert.equal(result.stderr.includes("smtp.example.test"), false);
  assert.equal(result.stderr.includes("mail-pass"), false);
});
