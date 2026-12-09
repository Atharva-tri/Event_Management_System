const express = require('express');
const Event = require('../model/Event');
const Registration = require('../model/Registration');
const { requireAuth } = require('../middleware/authMiddleware');

const router = express.Router();

// GET /dashboard
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const orgId = req.org._id;
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [allEvents, totalRegistrations, recentRegistrations, eventRegCounts] =
      await Promise.all([
        Event.find({ organization: orgId }).sort({ date: 1, startTime: 1 }).lean(),
        Registration.countDocuments({ organization: orgId }),
        Registration.find({ organization: orgId })
          .populate('event', 'name slug date')
          .sort({ createdAt: -1 })
          .limit(8)
          .lean(),
        Registration.aggregate([
          { $match: { organization: orgId } },
          { $group: { _id: '$event', count: { $sum: 1 } } },
        ]),
      ]);

    const regCountByEvent = new Map(
      eventRegCounts.map((row) => [String(row._id), row.count])
    );

    const upcomingEvents = [];
    const pastEvents = [];
    let totalActiveEvents = 0;

    for (const ev of allEvents) {
      const eventDate = new Date(ev.date);
      const isUpcoming = eventDate >= startOfToday;
      const enriched = {
        ...ev,
        registrationCount: regCountByEvent.get(String(ev._id)) || 0,
      };

      if (ev.status === 'published' && !ev.isTakenDown && isUpcoming) {
        totalActiveEvents += 1;
      }

      if (isUpcoming) {
        upcomingEvents.push(enriched);
      } else {
        pastEvents.push(enriched);
      }
    }

    // Show most recent past events first
    pastEvents.sort((a, b) => new Date(b.date) - new Date(a.date));

    res.render('dashboard/index', {
      pageTitle: 'Organization Dashboard',
      org: req.org,
      stats: {
        totalEvents: allEvents.length,
        totalActiveEvents,
        totalRegistrations,
      },
      upcomingEvents,
      pastEvents,
      recentRegistrations,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
