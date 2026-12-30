const multer = require("multer");
const { BAD_REQUEST } = require("../constants/httpStatus");
const messages = require("../constants/messages");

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

const verifyUploads = (req, res, next) => {
  const files = req.files || (req.file ? [req.file] : []);
  const bad = files.find((file) => !signatureMatches(file.buffer, file.mimetype));
  if (!bad) return next();
  const err = new Error(messages.common.imageType);
  err.status = BAD_REQUEST;
  next(err);
};

const wrap = (middleware) => (req, res, next) =>
  middleware(req, res, (err) =>
    err ? next(err) : verifyUploads(req, res, next),
  );

// shortcut: EXIF metadata is not stripped from uploaded photos.
const imageUpload = {
  single: (field) => wrap(uploader.single(field)),
  array: (field, maxCount) => wrap(uploader.array(field, maxCount)),
};

module.exports = { imageUpload };
