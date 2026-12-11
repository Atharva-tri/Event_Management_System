const express = require('express');
const fs = require('fs');
const path = require('path');
const Event = require('../model/Event');
const TicketCategory = require('../model/TicketCategory');
const { resolveLandingPage } = require('../utils/landingDefaults');
const { resolveFormFields } = require('../utils/formBuilderUtils');
const { computeTicketAvailability } = require('../utils/ticketUtils');
const Registration = require('../model/Registration');
const Organization = require('../model/Organization');
const { validateSubmissionAgainstForm } = require('../utils/formBuilderUtils');
const { sendRegistrationConfirmation } = require('../config/mailer');
const crypto = require('crypto');
const QRCode = require('qrcode');
const formUpload = require('../config/formUpload');
const { createTicketDownloadToken, verifyTicketDownloadToken } = require('../utils/ticketDownload');

const router = express.Router();

function removeRegistrationUploads(files = []) {
  files.forEach((file) => fs.unlink(path.join(formUpload.uploadDir, path.basename(file.filename)), () => {}));
}

function handleRegistrationUploads(req, res, next) {
  formUpload.any()(req, res, (err) => {
    if (err) req.uploadError = err.message || 'The attached file could not be uploaded.';
    next();
  });
}

router.post('/:slug/register', handleRegistrationUploads, async (req, res, next) => {
  let reservedEvent = false;
  let reservedTicket = false;
  let keepUploadedFiles = false;
  let eventId;
  let ticketId;
  try {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const event = await Event.findOne({ slug }).populate('organization', 'name isActive');
    if (!event || event.status !== 'published' || event.isTakenDown || event.organization?.isActive === false) {
      removeRegistrationUploads(req.files);
      return res.status(404).render('public/not-found', { pageTitle: 'Event Not Found' });
    }
    eventId = event._id;
    const fields = resolveFormFields(event);
    const submitted = { ...(req.body.fields || {}) };
    const fileFields = new Set(fields.filter((field) => field.type === 'file').map((field) => field.fieldId));
    const errors = req.uploadError ? [req.uploadError] : [];
    for (const field of fields.filter((item) => item.type === 'file')) {
      const matchingFiles = (req.files || []).filter((file) => file.fieldname === `fields[${field.fieldId}]`);
      submitted[field.fieldId] = matchingFiles[0]
        ? { filename: matchingFiles[0].filename, originalName: matchingFiles[0].originalname }
        : null;
      if (matchingFiles.length > 1) errors.push(`${field.label} accepts one file only.`);
    }
    if ((req.files || []).some((file) => {
      const match = file.fieldname.match(/^fields\[([a-z0-9_]+)\]$/i);
      return !match || !fileFields.has(match[1]);
    })) errors.push('A file was attached to an unknown form field.');
    const { errors: fieldErrors, responses } = validateSubmissionAgainstForm(fields, submitted);
    errors.push(...fieldErrors);
    const ticket = await TicketCategory.findOne({ _id: req.body.ticketCategoryId, event: event._id });
    if (!ticket) errors.push('Please select a valid ticket category.');
    const currentTickets = await TicketCategory.find({ event: event._id }).sort({ createdAt: 1 }).lean();
    const availability = computeTicketAvailability(event, currentTickets);
    if (!availability.canRegister) errors.push(availability.stateMessage);
    if (errors.length) {
      removeRegistrationUploads(req.files);
      return res.status(400).render('public/event-landing', {
        pageTitle: event.name, event: event.toObject(), organization: event.organization,
        landingPage: resolveLandingPage(event), isPreview: false, tickets: availability.categories,
        availability, formFields: fields, regErrors: errors, oldFields: submitted,
        selectedTicketId: req.body.ticketCategoryId || '',
      });
    }

    const now = new Date();
    const eventQuery = {
      _id: event._id,
      status: 'published',
      isTakenDown: false,
      $and: [
        { $or: [{ registrationStartDate: null }, { registrationStartDate: { $lte: now } }] },
        { $or: [{ registrationEndDate: null }, { registrationEndDate: { $gt: now } }] },
      ],
    };
    if (event.maxRegistrations > 0) eventQuery.registrationsCount = { $lt: event.maxRegistrations };
    const eventReservation = await Event.updateOne(eventQuery, { $inc: { registrationsCount: 1 } });
    if (!eventReservation.modifiedCount) throw Object.assign(new Error('The event has reached its registration limit or is no longer open.'), { capacity: true });
    reservedEvent = true;

    ticketId = ticket._id;
    const ticketReservation = await TicketCategory.updateOne(
      { _id: ticket._id, event: event._id, $expr: { $lt: ['$registeredCount', '$quantity'] } },
      { $inc: { registeredCount: 1 } }
    );
    if (!ticketReservation.modifiedCount) throw Object.assign(new Error('That ticket category just sold out. Please choose another.'), { capacity: true });
    reservedTicket = true;

    const values = Object.fromEntries(responses.map((item) => [item.fieldId, item.value]));
    const nameField = fields.find((field) => /name/i.test(field.label) && field.type !== 'checkbox');
    const emailField = fields.find((field) => field.type === 'email');
    const phoneField = fields.find((field) => field.type === 'phone');
    const registration = await Registration.create({
      registrationId: `EVT-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      event: event._id, organization: event.organization._id, ticketCategory: ticket._id,
      ticketCategoryName: ticket.name,
      participantName: String(values[nameField?.fieldId] || 'Participant'),
      participantEmail: String(values[emailField?.fieldId] || ''),
      participantPhone: String(values[phoneField?.fieldId] || ''), responses,
    });
    reservedEvent = false;
    reservedTicket = false;
    keepUploadedFiles = true;
    let emailSent = false;
    try { emailSent = await sendRegistrationConfirmation(registration, event); }
    catch (mailErr) { console.error('Registration confirmation email failed:', mailErr.message); }
    let ticketQr = '';
    try {
      ticketQr = await QRCode.toDataURL(JSON.stringify({ event: event.slug, registrationId: registration.registrationId }), {
        errorCorrectionLevel: 'M', margin: 1, width: 240,
      });
    } catch (qrErr) {
      console.error('Registration ticket QR generation failed:', qrErr.message);
    }
    const ticketDownloadToken = createTicketDownloadToken(event.slug, registration.registrationId);
    return res.render('public/confirmation', {
      pageTitle: 'Registration confirmed', event, registration, emailSent, ticketQr,
      ticketDownloadUrl: `/event/ticket/${encodeURIComponent(ticketDownloadToken)}.png`,
    });
  } catch (err) {
    if (reservedTicket && ticketId) await TicketCategory.updateOne({ _id: ticketId }, { $inc: { registeredCount: -1 } }).catch(() => {});
    if (reservedEvent && eventId) await Event.updateOne({ _id: eventId }, { $inc: { registrationsCount: -1 } }).catch(() => {});
    if (!keepUploadedFiles) removeRegistrationUploads(req.files);
    if (err.capacity && eventId) {
      const event = await Event.findById(eventId).lean();
      const organization = await Organization.findById(event.organization).lean();
      const rawTickets = await TicketCategory.find({ event: event._id }).sort({ createdAt: 1 }).lean();
      const availability = computeTicketAvailability(event, rawTickets);
      return res.status(409).render('public/event-landing', {
        pageTitle: event.name, event, organization, landingPage: resolveLandingPage(event), isPreview: false,
        tickets: availability.categories, availability, formFields: resolveFormFields(event),
        regErrors: [err.message], oldFields: req.body.fields || {},
        selectedTicketId: req.body.ticketCategoryId || '',
      });
    }
    return next(err);
  }
});

router.get('/ticket/:token.png', async (req, res, next) => {
  try {
    const token = String(req.params.token || '').replace(/\.png$/, '');
    const ticket = verifyTicketDownloadToken(token);
    if (!ticket) return res.status(404).send('Ticket download link is invalid or expired.');
    const event = await Event.findOne({ slug: ticket.eventSlug }).select('_id').lean();
    if (!event) return res.status(404).send('Ticket not found.');
    const registration = await Registration.findOne({ registrationId: ticket.registrationId, event: event._id }).lean();
    if (!registration) return res.status(404).send('Ticket not found.');
    const png = await QRCode.toBuffer(JSON.stringify({ event: ticket.eventSlug, registrationId: registration.registrationId }), {
      errorCorrectionLevel: 'M', margin: 1, width: 480, type: 'png',
    });
    res.type('png');
    res.setHeader('Content-Disposition', `attachment; filename="${registration.registrationId}-ticket.png"`);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.send(png);
  } catch (err) { return next(err); }
});

// GET /event/:slug -> Public landing page (no auth required)
router.get('/:slug', async (req, res, next) => {
  try {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const event = await Event.findOne({ slug })
      .populate('organization', 'name logo email phone description isActive')
      .lean();

    if (
      !event ||
      event.status === 'draft' ||
      event.isTakenDown ||
      !event.organization ||
      event.organization.isActive === false
    ) {
      return res.status(404).render('public/not-found', {
        pageTitle: 'Event Not Found',
      });
    }

    const landingPage = resolveLandingPage(event);
    const formFields = resolveFormFields(event);
    const rawTickets = await TicketCategory.find({ event: event._id })
      .sort({ createdAt: 1 })
      .lean();
    const availability = computeTicketAvailability(event, rawTickets);

    return res.render('public/event-landing', {
      pageTitle: event.name,
      event,
      organization: event.organization,
      landingPage,
      isPreview: false,
      tickets: availability.categories,
      availability,
      formFields,
      regErrors: [],
      oldFields: {},
      selectedTicketId: '',
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
