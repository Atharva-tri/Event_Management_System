const path = require('path');
const fs = require('fs');
const multer = require('multer');

const uploadDir = path.join(__dirname, '..', 'PrivateUploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
const allowedTypes = new Map([
  ['application/pdf', '.pdf'],
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
]);

module.exports = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (_req, file, callback) => {
      const extension = allowedTypes.get(file.mimetype);
      callback(null, `response-${Date.now()}-${require('crypto').randomBytes(5).toString('hex')}${extension}`);
    },
  }),
  fileFilter: (_req, file, callback) => {
    if (!allowedTypes.has(file.mimetype)) return callback(new Error('Upload a PDF, JPG, PNG, or WEBP file.'));
    return callback(null, true);
  },
  limits: { fileSize: 5 * 1024 * 1024, files: 10, fields: 120 },
});
module.exports.uploadDir = uploadDir;
