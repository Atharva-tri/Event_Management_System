const express = require('express');
const {
  requireAuth,
  requireOwnedEvent,
  setFlash,
} = require('../middleware/authMiddleware');
const {
  FIELD_TYPES,
  PRESET_FIELDS,
  resolveFormFields,
  sanitizeFormFields,
} = require('../utils/formBuilderUtils');

const router = express.Router();

router.use(requireAuth);

// GET /events/:id/form-builder
router.get('/:id/form-builder', requireOwnedEvent, (req, res) => {
  const event = req.event;
  res.render('events/form-builder', {
    pageTitle: `Form Builder: ${event.name}`,
    event,
    formFields: resolveFormFields(event),
    fieldTypes: FIELD_TYPES,
    presetFields: PRESET_FIELDS,
    errors: [],
  });
});

// POST /events/:id/form-builder
router.post('/:id/form-builder', requireOwnedEvent, async (req, res, next) => {
  try {
    const event = req.event;

    let rawFields = [];
    try {
      rawFields = req.body.formPayload ? JSON.parse(req.body.formPayload) : [];
    } catch (_e) {
      return res.status(400).render('events/form-builder', {
        pageTitle: `Form Builder: ${event.name}`,
        event,
        formFields: resolveFormFields(event),
        fieldTypes: FIELD_TYPES,
        presetFields: PRESET_FIELDS,
        errors: ['Invalid form builder payload submitted. Please try again.'],
      });
    }

    const { errors, fields } = sanitizeFormFields(rawFields);
    if (errors.length > 0) {
      return res.status(400).render('events/form-builder', {
        pageTitle: `Form Builder: ${event.name}`,
        event,
        formFields: Array.isArray(rawFields) ? rawFields : resolveFormFields(event),
        fieldTypes: FIELD_TYPES,
        presetFields: PRESET_FIELDS,
        errors,
      });
    }

    event.formFields = fields;
    event.formInitialized = true;
    await event.save();

    if (req.body.submitAction === 'preview') {
      return res.redirect(`/events/${event._id}/preview`);
    }

    setFlash(req, 'success', 'Dynamic registration form saved.');
    return res.redirect(`/events/${event._id}/form-builder`);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
