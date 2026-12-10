const express = require('express');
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

const router = express.Router();

router.post('/:slug/register', async (req, res, next) => {
  let reservedEvent = false;
  let reservedTicket = false;
  let eventId;
  let ticketId;
  try {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const event = await Event.findOne({ slug }).populate('organization', 'name isActive');
    if (!event || event.status !== 'published' || event.isTakenDown || !event.organization?.isActive) {
      return res.status(404).render('public/not-found', { pageTitle: 'Event Not Found' });
    }
    eventId = event._id;
    const fields = resolveFormFields(event);
    const submitted = req.body.fields || {};
    const { errors, responses } = validateSubmissionAgainstForm(fields, submitted);
    const ticket = await TicketCategory.findOne({ _id: req.body.ticketCategoryId, event: event._id });
    if (!ticket) errors.push('Please select a valid ticket category.');
    const currentTickets = await TicketCategory.find({ event: event._id }).sort({ createdAt: 1 }).lean();
    const availability = computeTicketAvailability(event, currentTickets);
    if (!availability.canRegister) errors.push(availability.stateMessage);
    if (errors.length) {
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
    let emailSent = false;
    try { emailSent = await sendRegistrationConfirmation(registration, event); }
    catch (mailErr) { console.error('Registration confirmation email failed:', mailErr.message); }
    return res.render('public/confirmation', { pageTitle: 'Registration confirmed', event, registration, emailSent });
  } catch (err) {
    if (reservedTicket && ticketId) await TicketCategory.updateOne({ _id: ticketId }, { $inc: { registeredCount: -1 } }).catch(() => {});
    if (reservedEvent && eventId) await Event.updateOne({ _id: eventId }, { $inc: { registrationsCount: -1 } }).catch(() => {});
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
      !event.organization.isActive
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
