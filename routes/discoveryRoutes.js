const express = require('express');
const { DISCOVERY_CATEGORIES, getPublicEventCards } = require('../utils/publicEventDiscovery');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const search = String(req.query.q || '').trim().slice(0, 80);
    const requestedCategory = String(req.query.category || '').trim();
    const category = DISCOVERY_CATEGORIES.includes(requestedCategory) ? requestedCategory : '';
    const availableOnly = req.query.available === '1';
    const events = await getPublicEventCards({ search, category, availableOnly });
    return res.render('discover/index', {
      pageTitle: 'Discover Events',
      events,
      categories: DISCOVERY_CATEGORIES,
      filters: { search, category, availableOnly },
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
