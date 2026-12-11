const { v2: cloudinary } = require('cloudinary');

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME || process.env.CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

function isConfigured() {
  return Boolean(
    (process.env.CLOUDINARY_CLOUD_NAME || process.env.CLOUD_NAME) &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
  );
}

function uploadImage(file, folder) {
  if (!isConfigured()) return Promise.reject(new Error('Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.'));
  if (!file?.buffer) return Promise.reject(new Error('The uploaded image data is missing.'));

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({
      folder,
      resource_type: 'image',
      use_filename: true,
      unique_filename: true,
      overwrite: false,
    }, (error, result) => {
      if (error) return reject(error);
      file.filename = result.public_id;
      file.public_id = result.public_id;
      file.secure_url = result.secure_url;
      file.url = result.secure_url;
      resolve(result);
    });
    stream.end(file.buffer);
  });
}

function publicIdFromUrl(imageUrl) {
  try {
    const url = new URL(imageUrl);
    if (url.hostname !== 'res.cloudinary.com') return null;
    const marker = '/image/upload/';
    const markerIndex = url.pathname.indexOf(marker);
    if (markerIndex < 0) return null;
    const parts = url.pathname.slice(markerIndex + marker.length).split('/').filter(Boolean);
    if (parts[0] && /^v\d+$/.test(parts[0])) parts.shift();
    if (!parts.length) return null;
    parts[parts.length - 1] = parts[parts.length - 1].replace(/\.[a-z0-9]+$/i, '');
    return decodeURIComponent(parts.join('/'));
  } catch (_err) {
    return null;
  }
}

async function deleteCloudinaryImage(imageUrl) {
  const publicId = publicIdFromUrl(imageUrl);
  if (!publicId) return false;
  await cloudinary.uploader.destroy(publicId, { resource_type: 'image', invalidate: true });
  return true;
}

module.exports = { cloudinary, isConfigured, uploadImage, publicIdFromUrl, deleteCloudinaryImage };
