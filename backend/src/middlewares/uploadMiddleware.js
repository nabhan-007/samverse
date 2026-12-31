const multer = require("multer");
const sharp = require("sharp");
const { BAD_REQUEST } = require("../constants/httpStatus");
const messages = require("../constants/messages");

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

const allowed = ["image/jpeg", "image/png", "image/webp"];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const signatureMatches = (buffer, mimetype) => {
  if (!Buffer.isBuffer(buffer)) return false;
  if (mimetype === "image/jpeg")
    return (
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff
    );
  if (mimetype === "image/png")
    return buffer.length >= 8 && PNG.every((byte, index) => buffer[index] === byte);
  if (mimetype === "image/webp")
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  return false;
};

// Images stay in memory and go to imageStore, which writes to R2 when the five
// R2_* keys are set and to local disk otherwise.
const uploader = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 10 },
  fileFilter: (req, file, cb) => {
    if (!allowed.includes(file.mimetype)) {
      const err = new Error(messages.common.imageType);
      err.status = BAD_REQUEST;
      return cb(err);
    }
    cb(null, true);
  },
});

const badRequest = (message) => {
  const err = new Error(message);
  err.status = BAD_REQUEST;
  return err;
};

// 40 MP covers any product camera while bounding decode memory against
// decompression bombs (sharp's default allows ~268 MP).
const MAX_INPUT_PIXELS = 40_000_000;

// Re-encoding strips EXIF/GPS metadata; rotate() applies EXIF orientation first.
const reencode = async (file) => {
  let image = sharp(file.buffer, {
    failOn: "error",
    limitInputPixels: MAX_INPUT_PIXELS,
  }).rotate();
  if (file.mimetype === "image/jpeg") image = image.jpeg({ quality: 85 });
  else if (file.mimetype === "image/png") image = image.png();
  else if (file.mimetype === "image/webp") image = image.webp({ quality: 85 });
  else throw new Error(messages.common.imageType);
  return image.toBuffer();
};

const verifyUploads = async (req, res, next) => {
  const files = req.files || (req.file ? [req.file] : []);
  for (const file of files) {
    if (!signatureMatches(file.buffer, file.mimetype))
      return next(badRequest(messages.common.imageType));
    let buffer;
    try {
      buffer = await reencode(file);
    } catch {
      return next(badRequest(messages.common.imageType));
    }
    if (buffer.length > MAX_IMAGE_BYTES)
      return next(badRequest(messages.common.imageTooLarge));
    file.buffer = buffer;
    file.size = buffer.length;
  }
  next();
};

const wrap = (middleware) => (req, res, next) =>
  middleware(req, res, (err) => {
    if (err) return next(err);
    verifyUploads(req, res, next).catch(next);
  });

const imageUpload = {
  single: (field) => wrap(uploader.single(field)),
  array: (field, maxCount) => wrap(uploader.array(field, maxCount)),
};

module.exports = { imageUpload };
