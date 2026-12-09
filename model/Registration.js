const mongoose = require('mongoose');

const responseItemSchema = new mongoose.Schema(
  {
    fieldId: { type: String, required: true },
    label: { type: String, required: true },
    type: { type: String, required: true },
    value: { type: mongoose.Schema.Types.Mixed, default: '' },
  },
  { _id: false }
);

const registrationSchema = new mongoose.Schema(
  {
    registrationId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: true,
      index: true,
    },
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    ticketCategory: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TicketCategory',
      default: null,
    },
    ticketCategoryName: {
      type: String,
      trim: true,
      default: 'General',
    },
    participantName: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    participantEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    participantPhone: {
      type: String,
      trim: true,
      default: '',
      index: true,
    },
    responses: {
      type: [responseItemSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

registrationSchema.index({ organization: 1, createdAt: -1 });
registrationSchema.index({ event: 1, createdAt: -1 });

module.exports = mongoose.model('Registration', registrationSchema);
