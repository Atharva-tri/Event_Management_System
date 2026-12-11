function requirePlatformAdmin(req, res, next) {
  if (!req.session?.platformAdmin) return res.redirect('/admin/login');
  return next();
}

module.exports = { requirePlatformAdmin };
