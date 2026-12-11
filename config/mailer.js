const nodemailer = require('nodemailer');

let transporter;
function getTransporter() {
  if (transporter) return transporter;
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) return null;
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return transporter;
}

async function sendRegistrationConfirmation(registration, event) {
  if (!registration.participantEmail) return false;
  const mailer = getTransporter();
  if (!mailer) return false;
  await mailer.sendMail({
    from: process.env.EMAIL_FROM || 'Eventova <noreply@eventflow.local>',
    to: registration.participantEmail,
    subject: `Registration confirmed: ${event.name}`,
    text: `Hello ${registration.participantName},\n\nYour registration for ${event.name} is confirmed.\nTicket: ${registration.ticketCategoryName}\nRegistration ID: ${registration.registrationId}\nDate: ${new Date(event.date).toLocaleDateString('en-IN')} at ${event.startTime}\nVenue: ${event.venue}\n\nWe look forward to seeing you.`,
  });
  return true;
}

module.exports = { sendRegistrationConfirmation };
