require('dotenv').config();

const mongoose = require('mongoose');
const Organization = require('../model/Organization');
const Event = require('../model/Event');
const TicketCategory = require('../model/TicketCategory');

const demoEmail = 'demo@eventflow.local';
const demoPassword = 'EventFlowDemo2026!';

async function seedDemo() {
  if (process.env.NODE_ENV === 'production' || process.env.SEED_DEMO !== 'true') {
    throw new Error('Demo seeding is disabled. Set SEED_DEMO=true in a non-production environment to continue.');
  }
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');

  await mongoose.connect(process.env.MONGO_URI);
  let organization = await Organization.findOne({ email: demoEmail });
  if (!organization) {
    organization = await Organization.create({
      name: 'EventFlow Demo Organization',
      email: demoEmail,
      phone: '+1 555 010 2026',
      password: demoPassword,
      description: 'Demo account for exploring EventFlow event publishing and registration.',
    });
  }

  let event = await Event.findOne({ slug: 'eventflow-demo-day' });
  if (event && String(event.organization) !== String(organization._id)) {
    throw new Error('The eventflow-demo-day slug is already owned by another organization.');
  }
  if (!event) {
    const eventDate = new Date();
    eventDate.setDate(eventDate.getDate() + 14);
    event = await Event.create({
      organization: organization._id,
      name: 'EventFlow Demo Day',
      slug: 'eventflow-demo-day',
      description: 'A sample event to explore the EventFlow public page, registration form, and organizer dashboard.',
      category: 'Conference',
      date: eventDate,
      startTime: '10:00',
      endTime: '16:00',
      mode: 'offline',
      venue: 'Innovation Hall, 100 Main Street',
      organizerDetails: organization.name,
      contactEmail: organization.email,
      contactPhone: organization.phone,
      status: 'published',
      maxRegistrations: 70,
      registrationsCount: 0,
      registrationStartDate: new Date(Date.now() - 60_000),
      registrationEndDate: new Date(eventDate.getTime() - 24 * 60 * 60 * 1000),
      landingPage: {
        initialized: true,
        template: 'modern',
        theme: {
          primaryColor: '#14213d',
          accentColor: '#995b00',
          backgroundColor: '#e5e5e5',
          textColor: '#14213d',
          fontFamily: 'Inter, system-ui, sans-serif',
          buttonStyle: 'pill',
        },
        hero: {
          heading: 'A day for ideas in motion',
          subheading: 'Meet, make, and share what comes next.',
          description: 'Explore a sample public event page and try the participant registration flow.',
          highlights: ['Talks and workshops', 'Community networking', 'Free registration'],
        },
        sections: [
          { id: 'demo-about', type: 'about', title: 'About the day', enabled: true, order: 0, content: { body: 'A practical day of ideas, collaboration, and community.' } },
          { id: 'demo-schedule', type: 'schedule', title: 'Schedule', enabled: true, order: 1, content: { items: [] } },
          { id: 'demo-contact', type: 'contact', title: 'Contact', enabled: true, order: 2, content: { email: organization.email } },
        ],
      },
      formInitialized: true,
      formFields: [
        { fieldId: 'full_name', label: 'Full Name', type: 'short_text', required: true, placeholder: 'Enter your full name', order: 0, validation: { minLength: 2, maxLength: 100 } },
        { fieldId: 'email', label: 'Email Address', type: 'email', required: true, placeholder: 'you@example.com', order: 1 },
        { fieldId: 'phone', label: 'Phone Number', type: 'phone', required: true, placeholder: '+1 555 555 0100', order: 2 },
      ],
    });
  }

  for (const [name, quantity, description] of [
    ['General Admission', 50, 'Access to the full event and all open sessions.'],
    ['Workshop Pass', 20, 'Admission plus hands-on workshop access.'],
  ]) {
    await TicketCategory.updateOne(
      { event: event._id, name },
      { $setOnInsert: { organization: organization._id, quantity, registeredCount: 0, description } },
      { upsert: true }
    );
  }

  console.log('Demo data is ready.');
  console.log(`Organization login: ${demoEmail}`);
  console.log(`Organization password: ${demoPassword}`);
  console.log(`Public event: /event/${event.slug}`);
}

seedDemo()
  .catch((err) => {
    console.error(`Could not seed demo data: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(async () => mongoose.disconnect());
