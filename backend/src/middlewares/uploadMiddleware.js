const multer = require("multer");

const allowed = ["image/jpeg", "image/png", "image/webp"];

// Images stay in memory and go to imageStore, which writes to R2 when the five
// R2_* keys are set and to local disk otherwise.
const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 10 },
  fileFilter: (req, file, cb) => {
    if (!allowed.includes(file.mimetype)) {
      const err = new Error("Use a JPG, PNG or WebP image");
      err.status = 400;
      return cb(err);
    }
    cb(null, true);
  },
});

module.exports = { imageUpload };
