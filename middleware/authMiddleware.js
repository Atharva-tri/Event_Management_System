const mongoose = require('mongoose');
const Organization = require('../model/Organization');
const Event = require('../model/Event');

/**
 * Store a one-time flash message in the session.
 */
function setFlash(req, type, message) {
  req.session.flash = { type, message };
}

/**
 * Ensure the request comes from an authenticated, active organization.
 */
async function requireAuth(req, res, next) {
  try {
    if (!req.session || !req.session.orgId) {
      setFlash(req, 'error', 'Please log in to access your organization dashboard.');
      return res.redirect('/login');
    }

    const org = await Organization.findById(req.session.orgId).select('-password');
    if (!org || !org.isActive) {
      req.session.destroy(() => {});
      return res.redirect('/login');
    }

    req.org = org;
    res.locals.currentOrg = {
      id: org._id.toString(),
      name: org.name,
      email: org.email,
      logo: org.logo,
    };
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Redirect already logged-in organizations away from guest-only pages.
 */
function redirectIfAuthenticated(req, res, next) {
  if (req.session && req.session.orgId) {
    return res.redirect('/dashboard');
  }
  return next();
}

/**
 * Server-side ownership helper for organization-owned documents (e.g., Event).
 * Returns the document only if its `organization` field matches the logged-in org.
 */
async function findOwnedDocument(Model, docId, orgId) {
  if (!docId || !orgId) return null;
  return Model.findOne({ _id: docId, organization: orgId });
}

/**
 * Middleware that loads req.params.id Event and enforces server-side ownership.
 * Responds with 404 if missing/invalid ID and 403 if owned by another organization.
 */
async function requireOwnedEvent(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(404).send('Event not found.');
    }

    const event = await Event.findById(id);
    if (!event) {
      return res.status(404).send('Event not found.');
    }

    if (!event.organization.equals(req.org._id)) {
      return res.status(403).send('Forbidden: you do not have access to this event.');
    }

    req.event = event;
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  setFlash,
  requireAuth,
  redirectIfAuthenticated,
  findOwnedDocument,
  requireOwnedEvent,
};
