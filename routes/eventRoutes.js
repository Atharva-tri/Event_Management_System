const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const Event = require('../model/Event');
const TicketCategory = require('../model/TicketCategory');
const Registration = require('../model/Registration');
const upload = require('../config/upload');
const formUpload = require('../config/formUpload');
const { buildRegistrationCsv } = require('../utils/registrationCsv');
const { formatLocalDateInput, formatUtcDateInput } = require('../utils/dateInput');
const { uploadImage, deleteCloudinaryImage } = require('../config/cloudinary');
const {
  requireAuth,
  requireOwnedEvent,
  setFlash,
} = require('../middleware/authMiddleware');

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

const EVENT_CATEGORIES = [
  'Conference',
  'Workshop',
  'Hackathon',
  'Seminar',
  'Cultural',
  'Sports',
  'Meetup',
  'Other',
];

function deleteStoredUpload(publicUrlPath) {
  if (!publicUrlPath) return;
  if (publicUrlPath.startsWith('https://res.cloudinary.com/')) {
    deleteCloudinaryImage(publicUrlPath).catch((err) => console.error('Cloudinary image deletion failed:', err.message));
    return;
  }
  if (!publicUrlPath.startsWith('/uploads/')) return;
  const filename = path.basename(publicUrlPath);
  const fullPath = path.join(__dirname, '..', 'Public', 'uploads', filename);
  fs.unlink(fullPath, () => {});
}

function cleanupUploadedMedia(files) {
  if (!files) return;
  Object.values(files).flat().forEach((file) => {
    if (file.public_id) deleteCloudinaryImage(file.secure_url).catch(() => {});
    else if (file.filename) deleteStoredUpload(`/uploads/${file.filename}`);
  });
}

function handleEventMediaUpload(req, res, next) {
  upload.fields([
    { name: 'banner', maxCount: 1 },
    { name: 'logo', maxCount: 1 },
    { name: 'images', maxCount: 5 },
  ])(req, res, async (err) => {
    if (err) {
      req.uploadError = err.message || 'Failed to upload event media.';
      return next();
    }
    try {
      const folder = `eventflow/events/${req.params.id || 'new'}`;
      for (const file of Object.values(req.files || {}).flat()) await uploadImage(file, folder);
    } catch (uploadErr) {
      req.uploadError = 'Cloudinary could not store the event image. Check the Cloudinary credentials and try again.';
      cleanupUploadedMedia(req.files);
    }
    next();
  });
}

function slugify(text) {
  const base = (text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return base || 'event';
}

async function generateUniqueSlug(name, excludeEventId = null) {
  const baseSlug = slugify(name);
  let candidate = baseSlug;
  let counter = 1;

  while (true) {
    const query = { slug: candidate };
    if (excludeEventId) {
      query._id = { $ne: excludeEventId };
    }
    const existing = await Event.exists(query);
    if (!existing) return candidate;

    counter += 1;
    if (counter <= 10) {
      candidate = `${baseSlug}-${counter}`;
    } else {
      candidate = `${baseSlug}-${crypto.randomBytes(3).toString('hex')}`;
    }
  }
}

function validateEventInput(body) {
  const errors = [];

  const name = (body.name || '').trim();
  const category = (body.category || '').trim();
  const description = (body.description || '').trim();
  const dateStr = (body.date || '').trim();
  const startTime = (body.startTime || '').trim();
  const endTime = (body.endTime || '').trim();
  const mode = body.mode === 'online' ? 'online' : body.mode === 'offline' ? 'offline' : '';
  const venue = (body.venue || '').trim();
  const organizerDetails = (body.organizerDetails || '').trim();
  const contactEmail = (body.contactEmail || '').trim().toLowerCase();
  const contactPhone = (body.contactPhone || '').trim();
  const promoVideoUrl = (body.promoVideoUrl || '').trim();

  if (name.length < 3 || name.length > 150) {
    errors.push('Event name must be between 3 and 150 characters.');
  }
  if (!category) {
    errors.push('Event category is required.');
  }
  if (description.length < 10) {
    errors.push('Event description must be at least 10 characters.');
  }

  const parsedDate = dateStr ? new Date(dateStr) : null;
  if (!parsedDate || Number.isNaN(parsedDate.getTime())) {
    errors.push('Please select a valid event date.');
  }

  if (!startTime) {
    errors.push('Start time is required.');
  }
  if (!endTime) {
    errors.push('End time is required.');
  }
  if (startTime && endTime && endTime <= startTime) {
    errors.push('End time must be later than start time.');
  }

  if (!mode) {
    errors.push('Please select whether the event is online or offline.');
  }
  if (!venue) {
    errors.push('Venue or meeting location is required.');
  }
  if (!organizerDetails) {
    errors.push('Organizer details are required.');
  }
  if (!EMAIL_REGEX.test(contactEmail)) {
    errors.push('Please enter a valid contact email address.');
  }
  if (!PHONE_REGEX.test(contactPhone)) {
    errors.push('Please enter a valid contact phone number.');
  }
  if (promoVideoUrl) {
    try {
      if (!['http:', 'https:'].includes(new URL(promoVideoUrl).protocol)) throw new Error('Invalid protocol');
    } catch (_err) { errors.push('Please enter a valid promotional video URL.'); }
  }

  return {
    errors,
    clean: {
      name,
      category,
      description,
      date: parsedDate,
      dateInput: dateStr,
      startTime,
      endTime,
      mode,
      venue,
      organizerDetails,
      contactEmail,
      contactPhone,
      promoVideoUrl,
    },
  };
}

// All event management routes require authenticated organization
router.use(requireAuth);

// GET /events -> dashboard
router.get('/', (_req, res) => {
  res.redirect('/dashboard');
});

// GET /events/new -> create event form
router.get('/new', (req, res) => {
  res.render('events/form', {
    pageTitle: 'Create Event',
    isEdit: false,
    categories: EVENT_CATEGORIES,
    errors: [],
    eventData: {
      organizerDetails: req.org.name,
      contactEmail: req.org.email,
      contactPhone: req.org.phone,
      mode: 'offline',
    },
  });
});

// POST /events -> create event
router.post('/', handleEventMediaUpload, async (req, res, next) => {
  try {
    const { errors, clean } = validateEventInput(req.body);
    if (req.uploadError) {
      errors.unshift(req.uploadError);
    }

    if (errors.length > 0) {
      cleanupUploadedMedia(req.files);
      return res.status(400).render('events/form', {
        pageTitle: 'Create Event',
        isEdit: false,
        categories: EVENT_CATEGORIES,
        errors,
        eventData: {
          ...clean,
          date: clean.dateInput,
        },
      });
    }

    const slug = await generateUniqueSlug(clean.name);
    const bannerFile = req.files && req.files.banner ? req.files.banner[0] : null;
    const logoFile = req.files && req.files.logo ? req.files.logo[0] : null;

    const event = await Event.create({
      organization: req.org._id,
      name: clean.name,
      slug,
      category: clean.category,
      description: clean.description,
      date: clean.date,
      startTime: clean.startTime,
      endTime: clean.endTime,
      mode: clean.mode,
      venue: clean.venue,
      organizerDetails: clean.organizerDetails,
      contactEmail: clean.contactEmail,
      contactPhone: clean.contactPhone,
      banner: bannerFile ? bannerFile.secure_url : '',
      logo: logoFile ? logoFile.secure_url : '',
      images: (req.files?.images || []).map((file) => file.secure_url),
      promoVideoUrl: clean.promoVideoUrl,
      status: 'draft',
    });

    setFlash(req, 'success', `Event "${event.name}" created as a draft.`);
    return res.redirect(`/events/${event._id}/manage`);
  } catch (err) {
    cleanupUploadedMedia(req.files);
    return next(err);
  }
});

// GET /events/:id/manage -> event hub and participant management
router.get('/:id/manage', requireOwnedEvent, async (req, res, next) => {
  try {
  const [registrations, ticketCategories, dailyRegistrations] = await Promise.all([
      Registration.find({ event: req.event._id }).sort({ createdAt: -1 }).lean(),
      TicketCategory.find({ event: req.event._id }).sort({ createdAt: 1 }).lean(),
    Registration.aggregate([
      { $match: { event: req.event._id } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    ]);
    const totalCapacity = ticketCategories.reduce((sum, item) => sum + item.quantity, 0);
    res.render('events/manage', {
      pageTitle: `Manage: ${req.event.name}`,
      event: req.event,
      registrations,
      ticketCategories: ticketCategories.map((item) => ({
        ...item,
        remaining: Math.max(0, item.quantity - item.registeredCount),
      })),
      totalRegistrations: registrations.length,
      registrationTimeline: dailyRegistrations,
      seatsRemaining: Math.max(
        0,
        (req.event.maxRegistrations > 0
          ? Math.min(totalCapacity, req.event.maxRegistrations)
          : totalCapacity) - registrations.length
      ),
      formatLocalDateInput,
    });
  } catch (err) { next(err); }
});

router.get('/:id/export-csv', requireOwnedEvent, async (req, res, next) => {
  try {
    const registrations = await Registration.find({ event: req.event._id }).sort({ createdAt: 1 }).lean();
    const csv = buildRegistrationCsv(registrations);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${req.event.slug}-participants.csv"`);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.send(`\uFEFF${csv}`);
  } catch (err) { return next(err); }
});

router.get('/:id/registrations/:registrationId/files/:filename', requireOwnedEvent, async (req, res, next) => {
  try {
    const filename = path.basename(req.params.filename);
    const registration = await Registration.findOne({ _id: req.params.registrationId, event: req.event._id }).lean();
    const attachment = registration?.responses.find((item) => item.type === 'file' && item.value?.filename === filename);
    if (!attachment) return res.status(404).send('Attachment not found.');
    const fullPath = path.join(formUpload.uploadDir, filename);
    return res.download(fullPath, path.basename(attachment.value.originalName || 'attachment'));
  } catch (err) { return next(err); }
});

// GET /events/:id/edit -> edit event form
router.get('/:id/edit', requireOwnedEvent, (req, res) => {
  const ev = req.event;
  res.render('events/form', {
    pageTitle: `Edit: ${ev.name}`,
    isEdit: true,
    categories: EVENT_CATEGORIES,
    errors: [],
    eventData: {
      _id: ev._id,
      name: ev.name,
      category: ev.category,
      description: ev.description,
      date: formatUtcDateInput(ev.date),
      startTime: ev.startTime,
      endTime: ev.endTime,
      mode: ev.mode,
      venue: ev.venue,
      organizerDetails: ev.organizerDetails,
      contactEmail: ev.contactEmail,
      contactPhone: ev.contactPhone,
      banner: ev.banner,
      logo: ev.logo,
      slug: ev.slug,
      images: ev.images || [],
      promoVideoUrl: ev.promoVideoUrl || '',
    },
  });
});

// POST /events/:id/edit -> update event
router.post('/:id/edit', requireOwnedEvent, handleEventMediaUpload, async (req, res, next) => {
  try {
    const ev = req.event;
    const { errors, clean } = validateEventInput(req.body);
    if (req.uploadError) {
      errors.unshift(req.uploadError);
    }

    if (errors.length > 0) {
      cleanupUploadedMedia(req.files);
      return res.status(400).render('events/form', {
        pageTitle: `Edit: ${ev.name}`,
        isEdit: true,
        categories: EVENT_CATEGORIES,
        errors,
        eventData: {
          _id: ev._id,
          ...clean,
          date: clean.dateInput,
          banner: ev.banner,
          logo: ev.logo,
          images: ev.images || [],
          promoVideoUrl: ev.promoVideoUrl || '',
          slug: ev.slug,
        },
      });
    }

    const bannerFile = req.files && req.files.banner ? req.files.banner[0] : null;
    const logoFile = req.files && req.files.logo ? req.files.logo[0] : null;

    if (bannerFile) {
      deleteStoredUpload(ev.banner);
      ev.banner = bannerFile.secure_url;
    }
    if (logoFile) {
      deleteStoredUpload(ev.logo);
      ev.logo = logoFile.secure_url;
    }

    ev.name = clean.name;
    ev.category = clean.category;
    ev.description = clean.description;
    ev.date = clean.date;
    ev.startTime = clean.startTime;
    ev.endTime = clean.endTime;
    ev.mode = clean.mode;
    ev.venue = clean.venue;
    ev.organizerDetails = clean.organizerDetails;
    ev.contactEmail = clean.contactEmail;
    ev.contactPhone = clean.contactPhone;
    ev.promoVideoUrl = clean.promoVideoUrl;
    ev.images = [...(ev.images || []), ...(req.files?.images || []).map((file) => file.secure_url)];

    await ev.save();
    setFlash(req, 'success', `Event "${ev.name}" updated successfully.`);
    return res.redirect(`/events/${ev._id}/manage`);
  } catch (err) {
    cleanupUploadedMedia(req.files);
    return next(err);
  }
});

const ALLOWED_STATUS_TRANSITIONS = new Set(['draft', 'published', 'closed', 'cancelled']);

// POST /events/:id/status -> publish, unpublish, close registrations, or cancel
router.post('/:id/status', requireOwnedEvent, async (req, res, next) => {
  try {
    const ev = req.event;
    const nextStatus = String(req.body.status || '').trim();

    if (!ALLOWED_STATUS_TRANSITIONS.has(nextStatus)) {
      setFlash(req, 'error', 'Invalid event status requested.');
      return res.redirect(`/events/${ev._id}/manage`);
    }

    if (ev.isTakenDown && nextStatus === 'published') {
      setFlash(req, 'error', 'This event was taken down by an administrator and cannot be published.');
      return res.redirect(`/events/${ev._id}/manage`);
    }

    ev.status = nextStatus;
    await ev.save();

    const statusMessages = {
      published: `Event "${ev.name}" is now published at /event/${ev.slug}.`,
      draft: `Event "${ev.name}" unpublished and moved back to draft.`,
      closed: `Registrations for "${ev.name}" are now closed.`,
      cancelled: `Event "${ev.name}" has been marked as cancelled.`,
    };
    setFlash(req, 'success', statusMessages[nextStatus]);
    return res.redirect(`/events/${ev._id}/manage`);
  } catch (err) {
    return next(err);
  }
});

// POST /events/:id/delete -> delete owned event
router.post('/:id/delete', requireOwnedEvent, async (req, res, next) => {
  try {
    const ev = req.event;
    deleteStoredUpload(ev.banner);
    deleteStoredUpload(ev.logo);
    (ev.images || []).forEach(deleteStoredUpload);
    if (ev.landingPage?.hero?.bannerImage) {
      deleteStoredUpload(ev.landingPage.hero.bannerImage);
    }
    const registrations = await Registration.find({ event: ev._id }).select('responses').lean();
    registrations.flatMap((registration) => registration.responses || [])
      .filter((response) => response.type === 'file' && response.value?.filename)
      .forEach((response) => fs.unlink(path.join(formUpload.uploadDir, path.basename(response.value.filename)), () => {}));
    await Promise.all([
      TicketCategory.deleteMany({ event: ev._id, organization: req.org._id }),
      Registration.deleteMany({ event: ev._id, organization: req.org._id }),
      Event.deleteOne({ _id: ev._id, organization: req.org._id }),
    ]);
    setFlash(req, 'success', `Event "${ev.name}" deleted.`);
    return res.redirect('/dashboard');
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
