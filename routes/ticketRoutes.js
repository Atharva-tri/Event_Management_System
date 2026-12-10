const express = require('express');
const mongoose = require('mongoose');
const TicketCategory = require('../model/TicketCategory');
const {
  requireAuth,
  requireOwnedEvent,
  setFlash,
} = require('../middleware/authMiddleware');
const { computeTicketAvailability } = require('../utils/ticketUtils');

const router = express.Router();

function formatDateInput(dateVal) {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().split('T')[0];
}

function parseStartOfDay(dateStr) {
  if (!dateStr) return null;
  const d = new Date(`${dateStr}T00:00:00.000`);
  return Number.isNaN(d.getTime()) ? 'invalid' : d;
}

function parseEndOfDay(dateStr) {
  if (!dateStr) return null;
  const d = new Date(`${dateStr}T23:59:59.999`);
  return Number.isNaN(d.getTime()) ? 'invalid' : d;
}

async function renderTicketsPage(req, res, statusCode = 200, errors = [], oldCategory = {}) {
  const event = req.event;
  const categories = await TicketCategory.find({
    event: event._id,
    organization: req.org._id,
  })
    .sort({ createdAt: 1 })
    .lean();

  const availability = computeTicketAvailability(event, categories);

  return res.status(statusCode).render('events/tickets', {
    pageTitle: `Tickets & Capacity: ${event.name}`,
    event,
    availability,
    settingsInput: {
      maxRegistrations: event.maxRegistrations || 0,
      registrationStartDate: formatDateInput(event.registrationStartDate),
      registrationEndDate: formatDateInput(event.registrationEndDate),
    },
    oldCategory,
    errors,
  });
}

router.use(requireAuth);

// GET /events/:id/tickets
router.get('/:id/tickets', requireOwnedEvent, async (req, res, next) => {
  try {
    return await renderTicketsPage(req, res);
  } catch (err) {
    return next(err);
  }
});

// POST /events/:id/tickets/settings
router.post('/:id/tickets/settings', requireOwnedEvent, async (req, res, next) => {
  try {
    const event = req.event;
    const errors = [];

    const maxRaw = (req.body.maxRegistrations || '0').trim();
    const maxRegistrations = Number(maxRaw);
    if (!Number.isInteger(maxRegistrations) || maxRegistrations < 0) {
      errors.push('Maximum event registration limit must be 0 or a positive whole number.');
    }

    const startStr = (req.body.registrationStartDate || '').trim();
    const endStr = (req.body.registrationEndDate || '').trim();
    const startDate = parseStartOfDay(startStr);
    const endDate = parseEndOfDay(endStr);

    if (startDate === 'invalid') {
      errors.push('Registration start date is invalid.');
    }
    if (endDate === 'invalid') {
      errors.push('Registration end date is invalid.');
    }
    if (
      startDate &&
      endDate &&
      startDate !== 'invalid' &&
      endDate !== 'invalid' &&
      endDate < startDate
    ) {
      errors.push('Registration end date must be on or after the start date.');
    }

    if (errors.length > 0) {
      return await renderTicketsPage(req, res, 400, errors);
    }

    event.maxRegistrations = maxRegistrations;
    event.registrationStartDate = startDate;
    event.registrationEndDate = endDate;
    await event.save();

    setFlash(req, 'success', 'Event registration capacity and date window saved.');
    return res.redirect(`/events/${event._id}/tickets`);
  } catch (err) {
    return next(err);
  }
});

// POST /events/:id/tickets -> create new ticket category
router.post('/:id/tickets', requireOwnedEvent, async (req, res, next) => {
  try {
    const event = req.event;
    const name = (req.body.name || '').trim();
    const description = (req.body.description || '').trim();
    const quantity = Number((req.body.quantity || '').trim());
    const errors = [];

    if (!name || name.length > 80) {
      errors.push('Ticket category name is required (max 80 characters).');
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
      errors.push('Ticket quantity must be a whole number of at least 1.');
    }
    if (description.length > 300) {
      errors.push('Ticket description cannot exceed 300 characters.');
    }

    if (errors.length > 0) {
      return await renderTicketsPage(req, res, 400, errors, { name, description, quantity: req.body.quantity });
    }

    const duplicate = await TicketCategory.findOne({
      event: event._id,
      name: { $regex: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
    });
    if (duplicate) {
      return await renderTicketsPage(
        req,
        res,
        409,
        [`A ticket category named "${name}" already exists for this event.`],
        { name, description, quantity }
      );
    }

    await TicketCategory.create({
      event: event._id,
      organization: req.org._id,
      name,
      description,
      quantity,
    });

    setFlash(req, 'success', `Ticket category "${name}" added.`);
    return res.redirect(`/events/${event._id}/tickets`);
  } catch (err) {
    return next(err);
  }
});

// POST /events/:id/tickets/:ticketId/edit
router.post('/:id/tickets/:ticketId/edit', requireOwnedEvent, async (req, res, next) => {
  try {
    const event = req.event;
    const { ticketId } = req.params;

    if (!mongoose.isValidObjectId(ticketId)) {
      return res.status(404).send('Ticket category not found.');
    }

    const ticket = await TicketCategory.findOne({
      _id: ticketId,
      event: event._id,
      organization: req.org._id,
    });
    if (!ticket) {
      return res.status(404).send('Ticket category not found.');
    }

    const name = (req.body.name || '').trim();
    const description = (req.body.description || '').trim();
    const quantity = Number((req.body.quantity || '').trim());
    const errors = [];

    if (!name || name.length > 80) {
      errors.push('Ticket category name is required (max 80 characters).');
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
      errors.push('Quantity must be a whole number of at least 1.');
    } else if (quantity < ticket.registeredCount) {
      errors.push(
        `Cannot reduce "${ticket.name}" quantity below already registered seats (${ticket.registeredCount}).`
      );
    }

    if (errors.length > 0) {
      return await renderTicketsPage(req, res, 400, errors);
    }

    const duplicate = await TicketCategory.findOne({
      _id: { $ne: ticket._id },
      event: event._id,
      name: { $regex: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
    });
    if (duplicate) {
      return await renderTicketsPage(req, res, 409, [
        `Another ticket category named "${name}" already exists for this event.`,
      ]);
    }

    ticket.name = name;
    ticket.description = description;
    ticket.quantity = quantity;
    await ticket.save();

    setFlash(req, 'success', `Ticket category "${ticket.name}" updated.`);
    return res.redirect(`/events/${event._id}/tickets`);
  } catch (err) {
    return next(err);
  }
});

// POST /events/:id/tickets/:ticketId/delete
router.post('/:id/tickets/:ticketId/delete', requireOwnedEvent, async (req, res, next) => {
  try {
    const event = req.event;
    const { ticketId } = req.params;

    if (!mongoose.isValidObjectId(ticketId)) {
      return res.status(404).send('Ticket category not found.');
    }

    const ticket = await TicketCategory.findOne({
      _id: ticketId,
      event: event._id,
      organization: req.org._id,
    });
    if (!ticket) {
      return res.status(404).send('Ticket category not found.');
    }

    if (ticket.registeredCount > 0) {
      return await renderTicketsPage(req, res, 400, [
        `Cannot delete "${ticket.name}" because ${ticket.registeredCount} participant(s) have already registered under it.`,
      ]);
    }

    await TicketCategory.deleteOne({ _id: ticket._id, organization: req.org._id });
    setFlash(req, 'success', `Ticket category "${ticket.name}" deleted.`);
    return res.redirect(`/events/${event._id}/tickets`);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
