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

const router = express.Router();

function deleteStoredUploadIfUnique(publicUrlPath, event) {
  if (!publicUrlPath || !publicUrlPath.startsWith('/uploads/')) return;
  // Do not remove the file if it is still used as the event's main banner or logo
  if (publicUrlPath === event.banner || publicUrlPath === event.logo) return;
  const filename = path.basename(publicUrlPath);
  const fullPath = path.join(__dirname, '..', 'Public', 'uploads', filename);
  fs.unlink(fullPath, () => {});
}

function handleCustomBannerUpload(req, res, next) {
  upload.single('customBanner')(req, res, (err) => {
    if (err) {
      req.uploadError = err.message || 'Failed to upload custom banner.';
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
        deleteStoredUploadIfUnique(`/uploads/${req.file.filename}`, event);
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
      nextBanner = `/uploads/${req.file.filename}`;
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
      deleteStoredUploadIfUnique(`/uploads/${req.file.filename}`, req.event || {});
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
