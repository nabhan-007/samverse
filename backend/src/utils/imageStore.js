const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");

const LOCAL_DIR = path.join(__dirname, "../../uploads/products");
const LOCAL_PREFIX = "/uploads/products";
const EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

// Every key must be present before R2 is used. With no credentials the same
// calls write to local disk, so adding the keys later needs no code change;
// only images uploaded after that switch live in R2.
const config = () => {
  const env = process.env;
  const keys = [
    env.R2_ACCOUNT_ID,
    env.R2_ACCESS_KEY_ID,
    env.R2_SECRET_ACCESS_KEY,
    env.R2_BUCKET,
    env.R2_PUBLIC_URL,
  ];
  if (!keys.every(Boolean)) return null;
  return {
    bucket: env.R2_BUCKET,
    endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    publicUrl: env.R2_PUBLIC_URL.replace(/\/$/, ""),
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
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
