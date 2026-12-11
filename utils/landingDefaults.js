const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

const FONT_OPTIONS = [
  { label: 'EventFlow Sans (Oswald)', value: "'Oswald', system-ui, sans-serif" },
  { label: 'Clean Sans (Inter)', value: 'Inter, system-ui, sans-serif' },
  { label: 'Modern Geometric (Poppins)', value: "'Poppins', system-ui, sans-serif" },
  { label: 'Editorial Serif (Playfair Display)', value: "'Playfair Display', Georgia, serif" },
  { label: 'Tech Mono (JetBrains Mono)', value: "'JetBrains Mono', ui-monospace, monospace" },
];

const SECTION_CATALOG = [
  { type: 'about', label: 'About the Event', defaultTitle: 'About the Event' },
  { type: 'schedule', label: 'Event Schedule', defaultTitle: 'Event Schedule' },
  { type: 'speakers', label: 'Speakers / Guests', defaultTitle: 'Speakers & Guests' },
  { type: 'sponsors', label: 'Sponsors', defaultTitle: 'Our Sponsors' },
  { type: 'venue', label: 'Venue Details', defaultTitle: 'Venue & Directions' },
  { type: 'faqs', label: 'FAQs', defaultTitle: 'Frequently Asked Questions' },
  { type: 'contact', label: 'Contact Information', defaultTitle: 'Contact Us' },
];

const VALID_SECTION_TYPES = new Set(SECTION_CATALOG.map((s) => s.type));
const VALID_TEMPLATES = new Set(['classic', 'modern']);
const VALID_BUTTON_STYLES = new Set(['rounded', 'pill', 'square']);
const VALID_FONTS = new Set(FONT_OPTIONS.map((f) => f.value));

function makeSectionId(type, index) {
  return `${type}-${Date.now()}-${index}`;
}

function buildDefaultLandingPage(event) {
  return {
    initialized: false,
    template: 'classic',
    theme: {
      primaryColor: '#14213d',
      accentColor: '#995b00',
      backgroundColor: '#e5e5e5',
      textColor: '#14213d',
      fontFamily: FONT_OPTIONS[0].value,
      buttonStyle: 'rounded',
    },
    hero: {
      heading: event.name || 'Welcome to Our Event',
      subheading: `${event.category || 'Event'} • ${event.mode === 'online' ? 'Online Event' : 'In-Person Event'}`,
      description: event.description || '',
      highlights: ['Free Registration', 'Instant Confirmation'],
      bannerImage: event.banner || '',
    },
    sections: [
      {
        id: 'sec-about-1',
        type: 'about',
        title: 'About the Event',
        enabled: true,
        order: 0,
        content: {
          body: event.description || '',
        },
      },
      {
        id: 'sec-schedule-2',
        type: 'schedule',
        title: 'Event Schedule',
        enabled: true,
        order: 1,
        content: {
          items: [
            {
              time: event.startTime || '09:30',
              title: 'Registration & Opening Keynote',
              description: 'Check-in, welcome address, and event kickoff.',
            },
          ],
        },
      },
      {
        id: 'sec-speakers-3',
        type: 'speakers',
        title: 'Speakers & Guests',
        enabled: true,
        order: 2,
        content: {
          items: [],
        },
      },
      {
        id: 'sec-venue-4',
        type: 'venue',
        title: 'Venue & Directions',
        enabled: true,
        order: 3,
        content: {
          address: event.venue || '',
          notes: event.mode === 'online' ? 'Join link will be shared upon registration.' : '',
          mapLink: '',
        },
      },
      {
        id: 'sec-faqs-5',
        type: 'faqs',
        title: 'Frequently Asked Questions',
        enabled: true,
        order: 4,
        content: {
          items: [
            {
              question: 'Is there any registration fee?',
              answer: 'No, all tickets for this event are completely free.',
            },
          ],
        },
      },
      {
        id: 'sec-contact-6',
        type: 'contact',
        title: 'Contact Us',
        enabled: true,
        order: 5,
        content: {
          email: event.contactEmail || '',
          phone: event.contactPhone || '',
          website: '',
          note: event.organizerDetails || '',
        },
      },
    ],
  };
}

function resolveLandingPage(event) {
  const lp = event.landingPage;
  if (!lp || !lp.initialized) {
    return buildDefaultLandingPage(event);
  }

  const defaults = buildDefaultLandingPage(event);
  return {
    initialized: true,
    template: VALID_TEMPLATES.has(lp.template) ? lp.template : defaults.template,
    theme: {
      primaryColor: HEX_COLOR_REGEX.test(lp.theme?.primaryColor)
        ? lp.theme.primaryColor
        : defaults.theme.primaryColor,
      accentColor: HEX_COLOR_REGEX.test(lp.theme?.accentColor)
        ? lp.theme.accentColor
        : defaults.theme.accentColor,
      backgroundColor: HEX_COLOR_REGEX.test(lp.theme?.backgroundColor)
        ? lp.theme.backgroundColor
        : defaults.theme.backgroundColor,
      textColor: HEX_COLOR_REGEX.test(lp.theme?.textColor)
        ? lp.theme.textColor
        : defaults.theme.textColor,
      fontFamily: VALID_FONTS.has(lp.theme?.fontFamily)
        ? lp.theme.fontFamily
        : defaults.theme.fontFamily,
      buttonStyle: VALID_BUTTON_STYLES.has(lp.theme?.buttonStyle)
        ? lp.theme.buttonStyle
        : defaults.theme.buttonStyle,
    },
    hero: {
      heading: lp.hero?.heading || event.name || '',
      subheading: lp.hero?.subheading || '',
      description: lp.hero?.description || '',
      highlights: Array.isArray(lp.hero?.highlights) ? lp.hero.highlights : [],
      bannerImage: lp.hero?.bannerImage || '',
    },
    sections: Array.isArray(lp.sections)
      ? [...lp.sections].sort((a, b) => (a.order || 0) - (b.order || 0))
      : [],
  };
}

function sanitizeSectionContent(type, raw = {}) {
  switch (type) {
    case 'about':
      return {
        body: String(raw.body || '').trim(),
      };
    case 'schedule':
      return {
        items: (Array.isArray(raw.items) ? raw.items : [])
          .map((item) => ({
            time: String(item.time || '').trim(),
            title: String(item.title || '').trim(),
            description: String(item.description || '').trim(),
          }))
          .filter((item) => item.time || item.title || item.description),
      };
    case 'speakers':
      return {
        items: (Array.isArray(raw.items) ? raw.items : [])
          .map((item) => ({
            name: String(item.name || '').trim(),
            role: String(item.role || '').trim(),
            bio: String(item.bio || '').trim(),
            photoUrl: String(item.photoUrl || '').trim(),
          }))
          .filter((item) => item.name || item.role),
      };
    case 'sponsors':
      return {
        items: (Array.isArray(raw.items) ? raw.items : [])
          .map((item) => ({
            name: String(item.name || '').trim(),
            tier: String(item.tier || '').trim(),
            website: String(item.website || '').trim(),
          }))
          .filter((item) => item.name),
      };
    case 'venue':
      return {
        address: String(raw.address || '').trim(),
        notes: String(raw.notes || '').trim(),
        mapLink: String(raw.mapLink || '').trim(),
      };
    case 'faqs':
      return {
        items: (Array.isArray(raw.items) ? raw.items : [])
          .map((item) => ({
            question: String(item.question || '').trim(),
            answer: String(item.answer || '').trim(),
          }))
          .filter((item) => item.question || item.answer),
      };
    case 'contact':
      return {
        email: String(raw.email || '').trim(),
        phone: String(raw.phone || '').trim(),
        website: String(raw.website || '').trim(),
        note: String(raw.note || '').trim(),
      };
    default:
      return {};
  }
}

function sanitizeLandingPayload(payload, bannerImagePath) {
  const safeTemplate = VALID_TEMPLATES.has(payload.template) ? payload.template : 'classic';
  const rawTheme = payload.theme || {};
  const rawHero = payload.hero || {};
  const rawSections = Array.isArray(payload.sections) ? payload.sections : [];

  const highlights = (Array.isArray(rawHero.highlights) ? rawHero.highlights : [])
    .map((h) => String(h || '').trim())
    .filter(Boolean)
    .slice(0, 10);

  const sections = rawSections
    .filter((s) => s && VALID_SECTION_TYPES.has(s.type))
    .map((s, idx) => ({
      id: String(s.id || makeSectionId(s.type, idx)),
      type: s.type,
      title: String(s.title || SECTION_CATALOG.find((c) => c.type === s.type).defaultTitle).trim(),
      enabled: s.enabled !== false,
      order: idx,
      content: sanitizeSectionContent(s.type, s.content || {}),
    }));

  return {
    initialized: true,
    template: safeTemplate,
    theme: {
      primaryColor: HEX_COLOR_REGEX.test(rawTheme.primaryColor) ? rawTheme.primaryColor : '#14213d',
      accentColor: HEX_COLOR_REGEX.test(rawTheme.accentColor) ? rawTheme.accentColor : '#995b00',
      backgroundColor: HEX_COLOR_REGEX.test(rawTheme.backgroundColor)
        ? rawTheme.backgroundColor
        : '#e5e5e5',
      textColor: HEX_COLOR_REGEX.test(rawTheme.textColor) ? rawTheme.textColor : '#14213d',
      fontFamily: VALID_FONTS.has(rawTheme.fontFamily)
        ? rawTheme.fontFamily
        : FONT_OPTIONS[0].value,
      buttonStyle: VALID_BUTTON_STYLES.has(rawTheme.buttonStyle)
        ? rawTheme.buttonStyle
        : 'rounded',
    },
    hero: {
      heading: String(rawHero.heading || '').trim(),
      subheading: String(rawHero.subheading || '').trim(),
      description: String(rawHero.description || '').trim(),
      highlights,
      bannerImage: bannerImagePath,
    },
    sections,
  };
}

module.exports = {
  FONT_OPTIONS,
  SECTION_CATALOG,
  buildDefaultLandingPage,
  resolveLandingPage,
  sanitizeLandingPayload,
};
