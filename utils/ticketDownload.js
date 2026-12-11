const crypto = require('crypto');

function signingSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error('SESSION_SECRET is required to sign ticket downloads.');
  return secret;
}

function createTicketDownloadToken(eventSlug, registrationId, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({
    eventSlug,
    registrationId,
    expiresAt: now + (30 * 24 * 60 * 60 * 1000),
  })).toString('base64url');
  const signature = crypto.createHmac('sha256', signingSecret()).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function verifyTicketDownloadToken(token, now = Date.now()) {
  if (typeof token !== 'string') return null;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra !== undefined) return null;
  const expected = crypto.createHmac('sha256', signingSecret()).update(payload).digest();
  let actual;
  try { actual = Buffer.from(signature, 'base64url'); } catch (_err) { return null; }
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!decoded.eventSlug || !decoded.registrationId || !Number.isFinite(decoded.expiresAt) || decoded.expiresAt <= now) return null;
    return decoded;
  } catch (_err) { return null; }
}

module.exports = { createTicketDownloadToken, verifyTicketDownloadToken };
