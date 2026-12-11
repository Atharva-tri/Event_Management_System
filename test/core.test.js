const test = require('node:test');
const assert = require('node:assert/strict');
const { computeTicketAvailability } = require('../utils/ticketUtils');
const { validateSubmissionAgainstForm } = require('../utils/formBuilderUtils');
const { buildRegistrationCsv } = require('../utils/registrationCsv');
const { formatLocalDateInput, formatUtcDateInput } = require('../utils/dateInput');
const { createTicketDownloadToken, verifyTicketDownloadToken } = require('../utils/ticketDownload');
const { publicIdFromUrl } = require('../config/cloudinary');

test('ticket availability reports open seats and per-category remaining seats', () => {
  const result = computeTicketAvailability(
    { status: 'published', maxRegistrations: 8, registrationsCount: 3 },
    [
      { name: 'General', quantity: 5, registeredCount: 2 },
      { name: 'Workshop', quantity: 5, registeredCount: 1 },
    ],
    new Date('2026-01-01T00:00:00Z')
  );
  assert.equal(result.registrationState, 'open');
  assert.equal(result.eventRemaining, 5);
  assert.deepEqual(result.categories.map((ticket) => ticket.remaining), [3, 4]);
});

test('ticket availability blocks an upcoming registration window', () => {
  const result = computeTicketAvailability(
    { status: 'published', maxRegistrations: 0, registrationStartDate: new Date('2026-02-01T00:00:00Z') },
    [{ quantity: 10, registeredCount: 0 }],
    new Date('2026-01-01T00:00:00Z')
  );
  assert.equal(result.registrationState, 'upcoming');
  assert.equal(result.canRegister, false);
});

test('ticket availability blocks sold out, closed, and ended events', () => {
  const tickets = [{ quantity: 2, registeredCount: 2 }];
  assert.equal(computeTicketAvailability({ status: 'published' }, tickets).registrationState, 'sold_out');
  assert.equal(computeTicketAvailability({ status: 'closed' }, [{ quantity: 2, registeredCount: 0 }]).registrationState, 'closed');
  assert.equal(
    computeTicketAvailability(
      { status: 'published', registrationEndDate: new Date('2026-01-01T00:00:00Z') },
      [{ quantity: 2, registeredCount: 0 }],
      new Date('2026-01-01T00:00:00Z')
    ).registrationState,
    'ended'
  );
});

const fields = [
  { fieldId: 'name', label: 'Name', type: 'short_text', required: true, validation: { minLength: 2, maxLength: 30 } },
  { fieldId: 'email', label: 'Email', type: 'email', required: true },
  { fieldId: 'pass', label: 'Pass', type: 'dropdown', required: true, options: ['General', 'Workshop'] },
  { fieldId: 'topics', label: 'Topics', type: 'checkbox', required: false, options: ['Design', 'Code'] },
  { fieldId: 'proof', label: 'Proof', type: 'file', required: false },
];

test('dynamic form validation accepts valid submitted values and preserves all responses', () => {
  const result = validateSubmissionAgainstForm(fields, {
    name: 'Ada Lovelace', email: 'ada@example.com', pass: 'Workshop', topics: ['Design', 'Code'],
    proof: { filename: 'response-safe.pdf', originalName: 'portfolio.pdf' },
  });
  assert.deepEqual(result.errors, []);
  assert.equal(result.responses.length, fields.length);
  assert.deepEqual(result.responses.find((response) => response.fieldId === 'topics').value, ['Design', 'Code']);
  assert.equal(result.responses.find((response) => response.fieldId === 'proof').value.filename, 'response-safe.pdf');
});

test('dynamic form validation rejects missing, malformed, and unlisted answers', () => {
  const result = validateSubmissionAgainstForm(fields, {
    name: 'A', email: 'not-an-email', pass: 'VIP', topics: ['Design', 'Unlisted'],
  });
  assert.ok(result.errors.some((error) => error.includes('at least 2 characters')));
  assert.ok(result.errors.some((error) => error.includes('valid email')));
  assert.ok(result.errors.some((error) => error.includes('invalid option')));
  assert.ok(result.errors.some((error) => error.includes('invalid selection')));
});

test('dynamic form validation enforces required file upload fields', () => {
  const result = validateSubmissionAgainstForm(
    [{ fieldId: 'proof', label: 'Proof', type: 'file', required: true }],
    {}
  );
  assert.deepEqual(result.errors, ['Proof is required.']);
});

test('local date formatting preserves the calendar day shown by date inputs', () => {
  const localDate = new Date(2026, 11, 10, 0, 0, 0);
  assert.equal(formatLocalDateInput(localDate), '2026-12-10');
  assert.equal(formatLocalDateInput(null), '');
  assert.equal(formatUtcDateInput(new Date('2026-12-10T00:00:00.000Z')), '2026-12-10');
});

test('registration CSV includes every record and safely quotes dynamic answers', () => {
  const csv = buildRegistrationCsv([
    {
      registrationId: 'EVT-2026-AAAAAA', participantName: 'First Guest', participantEmail: 'first@example.test',
      participantPhone: '+10000000001', ticketCategoryName: 'General', createdAt: new Date('2026-12-10T12:00:00Z'),
      responses: [
        { fieldId: 'company', label: 'Company', type: 'short_text', value: 'QA, "Studio"' },
        { fieldId: 'notes', label: 'Notes', type: 'long_text', value: 'Line one,\n"line two"' },
        { fieldId: 'proof', label: 'Proof', type: 'file', value: { filename: 'private.pdf', originalName: 'supporting.pdf' } },
      ],
    },
    {
      registrationId: 'EVT-2026-BBBBBB', participantName: 'Second Guest', participantEmail: 'second@example.test',
      participantPhone: '', ticketCategoryName: 'Student', createdAt: new Date('2026-12-10T13:00:00Z'),
      responses: [{ fieldId: 'company', label: 'Company', type: 'short_text', value: '=HYPERLINK("x")' }],
    },
  ]);

  assert.equal((csv.match(/EVT-2026-/g) || []).length, 2);
  assert.match(csv, /"QA, ""Studio"""/);
  assert.match(csv, /"Line one,\n""line two"""/);
  assert.match(csv, /"File: supporting\.pdf"/);
  assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
});

test('ticket download tokens reject tampering and expiration', () => {
  const originalSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'unit-test-only-secret';
  try {
    const now = Date.UTC(2026, 11, 10);
    const token = createTicketDownloadToken('qa-event', 'EVT-2026-ABC123', now);
    assert.deepEqual(verifyTicketDownloadToken(token, now), {
      eventSlug: 'qa-event', registrationId: 'EVT-2026-ABC123', expiresAt: now + (30 * 24 * 60 * 60 * 1000),
    });
    assert.equal(verifyTicketDownloadToken(`${token}x`, now), null);
    assert.equal(verifyTicketDownloadToken(token, now + (31 * 24 * 60 * 60 * 1000)), null);
  } finally {
    if (originalSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSecret;
  }
});

test('Cloudinary URLs resolve to the exact public ID for cleanup', () => {
  assert.equal(
    publicIdFromUrl('https://res.cloudinary.com/demo-cloud/image/upload/v1234567890/eventflow/events/qa/banner.png'),
    'eventflow/events/qa/banner'
  );
  assert.equal(publicIdFromUrl('/uploads/local-banner.png'), null);
});
