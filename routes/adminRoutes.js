const express = require('express');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const Organization = require('../model/Organization');
const Event = require('../model/Event');
const Registration = require('../model/Registration');
const { requirePlatformAdmin } = require('../middleware/adminMiddleware');

const router = express.Router();

router.get('/login', (req, res) => {
  if (req.session.platformAdmin) return res.redirect('/admin');
  return res.render('admin/login', { pageTitle: 'Platform Admin', error: '' });
});

router.post('/login', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const adminEmail = String(process.env.PLATFORM_ADMIN_EMAIL || '').trim().toLowerCase();
    const passwordHash = process.env.PLATFORM_ADMIN_PASSWORD_HASH || '';
    const matches = adminEmail && passwordHash && email === adminEmail
      ? await bcrypt.compare(password, passwordHash)
      : false;
    if (!matches) {
      return res.status(401).render('admin/login', {
        pageTitle: 'Platform Admin',
        error: adminEmail && passwordHash ? 'Email or password is incorrect.' : 'Platform admin credentials are not configured.',
      });
    }
    await new Promise((resolve, reject) => req.session.regenerate((err) => err ? reject(err) : resolve()));
    req.session.platformAdmin = true;
    return req.session.save((err) => err ? next(err) : res.redirect('/admin'));
  } catch (err) { return next(err); }
});

router.post('/logout', requirePlatformAdmin, (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('connect.sid');
    return res.redirect('/admin/login');
  });
});

router.use(requirePlatformAdmin);

router.get('/', async (_req, res, next) => {
  try {
    const [organizations, events, totalRegistrations, orgCounts] = await Promise.all([
      Organization.find().select('name email phone isActive createdAt').sort({ createdAt: -1 }).lean(),
      Event.find().select('name slug status isTakenDown date organization createdAt').populate('organization', 'name email').sort({ createdAt: -1 }).lean(),
      Registration.countDocuments(),
      Organization.countDocuments(),
    ]);
    return res.render('admin/index', {
      pageTitle: 'Platform Admin', organizations, events,
      stats: { organizations: orgCounts, events: events.length, registrations: totalRegistrations },
    });
  } catch (err) { return next(err); }
});

router.post('/organizations/:id/active', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).send('Organization not found.');
    const isActive = req.body.isActive === 'true';
    const organization = await Organization.findByIdAndUpdate(req.params.id, { isActive }, { new: true });
    if (!organization) return res.status(404).send('Organization not found.');
    return res.redirect('/admin');
  } catch (err) { return next(err); }
});

router.post('/events/:id/takedown', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).send('Event not found.');
    const isTakenDown = req.body.isTakenDown === 'true';
    const event = await Event.findByIdAndUpdate(req.params.id, { isTakenDown }, { new: true });
    if (!event) return res.status(404).send('Event not found.');
    return res.redirect('/admin');
  } catch (err) { return next(err); }
});

module.exports = router;
