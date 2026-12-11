const mongoose = require('mongoose');

const landingSectionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    type: {
      type: String,
      enum: ['about', 'schedule', 'speakers', 'sponsors', 'venue', 'faqs', 'contact'],
      required: true,
    },
    title: { type: String, required: true, trim: true },
    enabled: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    content: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { _id: false }
);

const formFieldSchema = new mongoose.Schema(
  {
    fieldId: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: [
        'short_text',
        'long_text',
        'email',
        'phone',
        'number',
        'dropdown',
        'radio',
        'checkbox',
        'date',
        'file',
      ],
      required: true,
    },
    required: { type: Boolean, default: false },
    placeholder: { type: String, trim: true, default: '' },
    options: { type: [String], default: [] },
    validation: {
      minLength: { type: Number, default: null },
      maxLength: { type: Number, default: null },
      min: { type: Number, default: null },
      max: { type: Number, default: null },
    },
    order: { type: Number, default: 0 },
  },
  { _id: false }
);

const eventSchema = new mongoose.Schema(
  {
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Event name is required'],
      trim: true,
      minlength: [3, 'Event name must be at least 3 characters'],
      maxlength: [150, 'Event name cannot exceed 150 characters'],
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      required: [true, 'Event description is required'],
      trim: true,
    },
    category: {
      type: String,
      required: [true, 'Event category is required'],
      trim: true,
    },
    date: {
      type: Date,
      required: [true, 'Event date is required'],
    },
    startTime: {
      type: String,
      required: [true, 'Start time is required'],
      trim: true,
    },
    endTime: {
      type: String,
      required: [true, 'End time is required'],
      trim: true,
    },
    mode: {
      type: String,
      enum: ['online', 'offline'],
      required: [true, 'Event mode is required'],
      default: 'offline',
    },
    venue: {
      type: String,
      required: [true, 'Venue or meeting link is required'],
      trim: true,
    },
    organizerDetails: {
      type: String,
      trim: true,
      default: '',
    },
    contactEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    contactPhone: {
      type: String,
      trim: true,
      default: '',
    },
    banner: {
      type: String,
      default: '',
    },
    logo: {
      type: String,
      default: '',
    },
    images: { type: [String], default: [] },
    promoVideoUrl: { type: String, trim: true, default: '' },
    status: {
      type: String,
      enum: ['draft', 'published', 'closed', 'cancelled'],
      default: 'draft',
    },
    isTakenDown: {
      type: Boolean,
      default: false,
    },
    maxRegistrations: {
      type: Number,
      min: 0,
      default: 0,
    },
    registrationsCount: { type: Number, min: 0, default: 0 },
    registrationStartDate: {
      type: Date,
      default: null,
    },
    registrationEndDate: {
      type: Date,
      default: null,
    },
    landingPage: {
      initialized: { type: Boolean, default: false },
      template: {
        type: String,
        enum: ['classic', 'modern'],
        default: 'classic',
      },
      theme: {
        primaryColor: { type: String, default: '#14213d' },
        accentColor: { type: String, default: '#995b00' },
        backgroundColor: { type: String, default: '#e5e5e5' },
        textColor: { type: String, default: '#14213d' },
        fontFamily: { type: String, default: "'Oswald', system-ui, sans-serif" },
        buttonStyle: {
          type: String,
          enum: ['rounded', 'pill', 'square'],
          default: 'rounded',
        },
      },
      hero: {
        heading: { type: String, trim: true, default: '' },
        subheading: { type: String, trim: true, default: '' },
        description: { type: String, trim: true, default: '' },
        highlights: { type: [String], default: [] },
        bannerImage: { type: String, default: '' },
      },
      sections: {
        type: [landingSectionSchema],
        default: [],
      },
    },
    formInitialized: {
      type: Boolean,
      default: false,
    },
    formFields: {
      type: [formFieldSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

eventSchema.index({ organization: 1, date: 1 });

module.exports = mongoose.model('Event', eventSchema);
