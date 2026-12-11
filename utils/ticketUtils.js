/**
 * Compute per-category and event-wide seat availability and registration window status.
 */
function computeTicketAvailability(event, ticketCategories, now = new Date()) {
  const categories = Array.isArray(ticketCategories) ? ticketCategories : [];
  const totalRegistered = categories.reduce(
    (sum, cat) => sum + (Number(cat.registeredCount) || 0),
    0
  );
  const totalCategoryCapacity = categories.reduce(
    (sum, cat) => sum + (Number(cat.quantity) || 0),
    0
  );

  const hasEventCap = Number(event.maxRegistrations) > 0;
  const effectiveMaxCapacity = hasEventCap
    ? Math.min(Number(event.maxRegistrations), totalCategoryCapacity)
    : totalCategoryCapacity;

  const eventRemaining = hasEventCap
    ? Math.max(0, Number(event.maxRegistrations) - totalRegistered)
    : Math.max(0, totalCategoryCapacity - totalRegistered);

  const enrichedCategories = categories.map((cat) => {
    const qty = Number(cat.quantity) || 0;
    const reg = Number(cat.registeredCount) || 0;
    const rawRemaining = Math.max(0, qty - reg);
    const remaining = hasEventCap ? Math.min(rawRemaining, eventRemaining) : rawRemaining;

    return {
      ...cat,
      rawRemaining,
      remaining,
      isSoldOut: remaining <= 0,
    };
  });

  const start = event.registrationStartDate ? new Date(event.registrationStartDate) : null;
  const end = event.registrationEndDate ? new Date(event.registrationEndDate) : null;

  let registrationState = 'open';
  let stateMessage = 'Registrations are open.';

  if (event.isTakenDown) {
    registrationState = 'unavailable';
    stateMessage = 'This event is currently unavailable.';
  } else if (event.status === 'cancelled') {
    registrationState = 'cancelled';
    stateMessage = 'This event has been cancelled.';
  } else if (event.status === 'closed') {
    registrationState = 'closed';
    stateMessage = 'Registrations have been closed by the organizer.';
  } else if (categories.length === 0) {
    registrationState = 'no_tickets';
    stateMessage = 'No ticket categories are configured yet.';
  } else if (start && now < start) {
    registrationState = 'upcoming';
    stateMessage = `Registrations open on ${start.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })}.`;
  } else if (end && now >= end) {
    registrationState = 'ended';
    stateMessage = 'Registration deadline has passed.';
  } else if (eventRemaining <= 0) {
    registrationState = 'sold_out';
    stateMessage = 'All seats are sold out.';
  }

  return {
    categories: enrichedCategories,
    totalRegistered,
    totalCategoryCapacity,
    effectiveMaxCapacity,
    eventRemaining,
    registrationState,
    stateMessage,
    canRegister: registrationState === 'open',
  };
}

module.exports = {
  computeTicketAvailability,
};
