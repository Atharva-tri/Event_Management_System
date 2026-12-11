const fs = require('fs');
const path = require('path');
const express = require('express');
const upload = require('../config/upload');
const {
  requireAuth,
  requireOwnedEvent,
  setFlash,
} = require('../middleware/authMiddleware');
const {
  FONT_OPTIONS,
  SECTION_CATALOG,
  resolveLandingPage,
  sanitizeLandingPayload,
} = require('../utils/landingDefaults');
const { resolveFormFields } = require('../utils/formBuilderUtils');
const TicketCategory = require('../model/TicketCategory');
const { computeTicketAvailability } = require('../utils/ticketUtils');
const { uploadImage, deleteCloudinaryImage } = require('../config/cloudinary');

const router = express.Router();

function deleteStoredUploadIfUnique(publicUrlPath, event) {
  if (!publicUrlPath) return;
  // Do not remove the file if it is still used as the event's main banner or logo
  if (publicUrlPath === event.banner || publicUrlPath === event.logo) return;
  if (publicUrlPath.startsWith('https://res.cloudinary.com/')) {
    deleteCloudinaryImage(publicUrlPath).catch((err) => console.error('Cloudinary image deletion failed:', err.message));
    return;
  }
  if (!publicUrlPath.startsWith('/uploads/')) return;
  const filename = path.basename(publicUrlPath);
  const fullPath = path.join(__dirname, '..', 'Public', 'uploads', filename);
  fs.unlink(fullPath, () => {});
}

function handleCustomBannerUpload(req, res, next) {
  upload.single('customBanner')(req, res, async (err) => {
    if (err) {
      req.uploadError = err.message || 'Failed to upload custom banner.';
      return next();
    }
    if (req.file) {
      try { await uploadImage(req.file, `eventflow/events/${req.params.id || 'unknown'}/landing`); }
      catch (uploadErr) { req.uploadError = 'Cloudinary could not store the landing-page banner. Check the Cloudinary credentials and try again.'; }
    }
    next();
  });
}

router.use(requireAuth);

// GET /events/:id/builder
router.get('/:id/builder', requireOwnedEvent, (req, res) => {
  const event = req.event;
  const landingPage = resolveLandingPage(event);

  res.render('events/builder', {
    pageTitle: `Landing Page Builder: ${event.name}`,
    event,
    landingPage,
    fontOptions: FONT_OPTIONS,
    sectionCatalog: SECTION_CATALOG,
    errors: [],
  });
});

// POST /events/:id/builder
router.post('/:id/builder', requireOwnedEvent, handleCustomBannerUpload, async (req, res, next) => {
  try {
    const event = req.event;

    if (req.uploadError) {
      return res.status(400).render('events/builder', {
        pageTitle: `Landing Page Builder: ${event.name}`,
        event,
        landingPage: resolveLandingPage(event),
        fontOptions: FONT_OPTIONS,
        sectionCatalog: SECTION_CATALOG,
        errors: [req.uploadError],
      });
    }

    let parsedPayload = {};
    try {
      parsedPayload = req.body.builderPayload ? JSON.parse(req.body.builderPayload) : {};
    } catch (_e) {
      if (req.file) {
        deleteStoredUploadIfUnique(req.file.secure_url, event);
      }
      return res.status(400).render('events/builder', {
        pageTitle: `Landing Page Builder: ${event.name}`,
        event,
        landingPage: resolveLandingPage(event),
        fontOptions: FONT_OPTIONS,
        sectionCatalog: SECTION_CATALOG,
        errors: ['Invalid builder payload submitted. Please try again.'],
      });
    }

    const previousBanner = event.landingPage?.hero?.bannerImage || '';
    let nextBanner = previousBanner || event.banner || '';

    if (req.body.removeCustomBanner === 'true') {
      deleteStoredUploadIfUnique(previousBanner, event);
      nextBanner = '';
    } else if (req.file) {
      deleteStoredUploadIfUnique(previousBanner, event);
      nextBanner = req.file.secure_url;
    }

    event.landingPage = sanitizeLandingPayload(parsedPayload, nextBanner);
    await event.save();

    if (req.body.submitAction === 'preview') {
      return res.redirect(`/events/${event._id}/preview`);
    }

    setFlash(req, 'success', 'Landing page layout and sections saved.');
    return res.redirect(`/events/${event._id}/builder`);
  } catch (err) {
    if (req.file) {
      deleteStoredUploadIfUnique(req.file.secure_url, req.event || {});
    }
    return next(err);
  }
});

// GET /events/:id/preview
router.get('/:id/preview', requireOwnedEvent, async (req, res, next) => {
  try {
    const event = req.event;
    const landingPage = resolveLandingPage(event);
    const formFields = resolveFormFields(event);
    const rawTickets = await TicketCategory.find({
      event: event._id,
      organization: req.org._id,
    })
      .sort({ createdAt: 1 })
      .lean();
    const availability = computeTicketAvailability(event, rawTickets);

    res.render('public/event-landing', {
      pageTitle: `Preview: ${event.name}`,
      event,
      organization: req.org,
      landingPage,
      isPreview: true,
      tickets: availability.categories,
      availability,
      formFields,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
