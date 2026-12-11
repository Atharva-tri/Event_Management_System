const Event = require('../model/Event');
const TicketCategory = require('../model/TicketCategory');
const { computeTicketAvailability } = require('./ticketUtils');

const DISCOVERY_CATEGORIES = [
  'Conference', 'Workshop', 'Hackathon', 'Seminar',
  'Cultural', 'Sports', 'Meetup', 'Other',
];

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function registrationLabel(state) {
  if (state === 'open') return 'Registration open';
  if (state === 'upcoming') return 'Opens soon';
  if (state === 'sold_out') return 'Sold out';
  if (state === 'no_tickets') return 'Coming soon';
  return 'Registration closed';
}

async function getPublicEventCards({ search = '', category = '', availableOnly = false, includePast = false } = {}) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const query = {
    status: 'published',
    isTakenDown: { $ne: true },
  };
  if (!includePast) query.date = { $gte: today };
  if (DISCOVERY_CATEGORIES.includes(category)) query.category = category;

  const cleanSearch = String(search).trim().slice(0, 80);
  if (cleanSearch) {
    const safeSearch = new RegExp(escapeRegex(cleanSearch), 'i');
    query.$or = [
      { name: safeSearch },
      { description: safeSearch },
      { category: safeSearch },
      { venue: safeSearch },
    ];
  }

  const events = await Event.find(query)
    .populate({ path: 'organization', select: 'name logo isActive' })
    .sort({ date: 1, startTime: 1 })
    .lean();
  // Older organization records may predate isActive. Treat a missing flag as
  // active (the schema default) while still hiding organizations explicitly
  // deactivated by a platform admin.
  const visibleEvents = events.filter((event) => event.organization && event.organization.isActive !== false);
  if (!visibleEvents.length) return [];

  const categories = await TicketCategory.find({ event: { $in: visibleEvents.map((event) => event._id) } })
    .sort({ createdAt: 1 })
    .lean();
  const categoriesByEvent = new Map();
  for (const ticket of categories) {
    const key = String(ticket.event);
    if (!categoriesByEvent.has(key)) categoriesByEvent.set(key, []);
    categoriesByEvent.get(key).push(ticket);
  }

  const cards = visibleEvents.map((event) => {
    const availability = computeTicketAvailability(event, categoriesByEvent.get(String(event._id)) || []);
    return {
      event,
      availability,
      registrationLabel: registrationLabel(availability.registrationState),
      registrationClass: availability.registrationState.replace(/_/g, '-'),
      image: event.landingPage?.hero?.bannerImage || event.banner || '',
    };
  });

  const statePriority = { open: 0, upcoming: 1, no_tickets: 2, sold_out: 3, closed: 4, ended: 4 };
  cards.sort((a, b) => (statePriority[a.availability.registrationState] ?? 5)
    - (statePriority[b.availability.registrationState] ?? 5)
    || new Date(a.event.date) - new Date(b.event.date));

  return availableOnly ? cards.filter((card) => card.availability.canRegister) : cards;
}

module.exports = { DISCOVERY_CATEGORIES, getPublicEventCards };
