const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");
const { resolveStorage } = require("./storageDriver");

const LOCAL_DIR = path.join(__dirname, "../../uploads/products");
const LOCAL_PREFIX = "/uploads/products";
const EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

// Production uses R2 unless STORAGE_DRIVER=local is set explicitly; elsewhere
// the app falls back to local disk when the five R2 values are absent.
const config = () => {
  if (resolveStorage().driver !== "r2") return null;
  const env = process.env;
  return {
    bucket: String(env.R2_BUCKET).trim(),
    endpoint: `https://${String(env.R2_ACCOUNT_ID).trim()}.r2.cloudflarestorage.com`,
    publicUrl: String(env.R2_PUBLIC_URL).trim().replace(/\/$/, ""),
    credentials: {
      accessKeyId: String(env.R2_ACCESS_KEY_ID).trim(),
      secretAccessKey: String(env.R2_SECRET_ACCESS_KEY).trim(),
    },
  };
};

let client;
const getClient = (cfg) => {
  if (!client) {
    const { S3Client } = require("@aws-sdk/client-s3");
    client = new S3Client({
      region: "auto",
      endpoint: cfg.endpoint,
      forcePathStyle: true,
      credentials: cfg.credentials,
    });
  }
  return client;
};

const save = async ({ buffer, mimetype }) => {
  const key = `${Date.now()}-${crypto.randomUUID()}.${EXTENSIONS[mimetype] || "bin"}`;
  const cfg = config();

  if (cfg) {
    const { PutObjectCommand } = require("@aws-sdk/client-s3");
    await getClient(cfg).send(
      new PutObjectCommand({
        Bucket: cfg.bucket,
        Key: key,
        Body: buffer,
        ContentType: mimetype,
      }),
    );
    return { url: `${cfg.publicUrl}/${key}`, publicId: key };
  }

  await fs.mkdir(LOCAL_DIR, { recursive: true });
  await fs.writeFile(path.join(LOCAL_DIR, key), buffer);
  return { url: `${LOCAL_PREFIX}/${key}`, publicId: key };
};

const remove = async (publicId) => {
  if (!publicId) return;
  const cfg = config();

  if (cfg) {
    const { DeleteObjectCommand } = require("@aws-sdk/client-s3");
    await getClient(cfg).send(
      new DeleteObjectCommand({ Bucket: cfg.bucket, Key: publicId }),
    );
    return;
  }

  await fs.unlink(path.join(LOCAL_DIR, path.basename(publicId))).catch(() => {});
};

const backend = () => (config() ? "r2" : "local");

module.exports = { save, remove, backend };
