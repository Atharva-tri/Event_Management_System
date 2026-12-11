const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

const FIELD_TYPES = [
  { value: 'short_text', label: 'Short Text', hasOptions: false },
  { value: 'long_text', label: 'Long Text', hasOptions: false },
  { value: 'email', label: 'Email', hasOptions: false },
  { value: 'phone', label: 'Phone', hasOptions: false },
  { value: 'number', label: 'Number', hasOptions: false },
  { value: 'dropdown', label: 'Dropdown', hasOptions: true },
  { value: 'radio', label: 'Radio Buttons', hasOptions: true },
  { value: 'checkbox', label: 'Checkboxes', hasOptions: true },
  { value: 'date', label: 'Date', hasOptions: false },
  { value: 'file', label: 'File Upload', hasOptions: false },
];

const OPTION_FIELD_TYPES = new Set(['dropdown', 'radio', 'checkbox']);
const VALID_FIELD_TYPES = new Set(FIELD_TYPES.map((f) => f.value));

const PRESET_FIELDS = [
  { label: 'Full Name', type: 'short_text', required: true, placeholder: 'Enter your full name' },
  { label: 'Email Address', type: 'email', required: true, placeholder: 'you@example.com' },
  { label: 'Phone Number', type: 'phone', required: true, placeholder: '+91 98765 43210' },
  { label: 'College / University', type: 'short_text', required: false, placeholder: 'Your institution name' },
  { label: 'Course / Branch', type: 'short_text', required: false, placeholder: 'e.g., B.Tech CSE' },
  {
    label: 'Year of Study',
    type: 'dropdown',
    required: false,
    options: ['1st Year', '2nd Year', '3rd Year', '4th Year', 'Postgraduate', 'Other'],
  },
  { label: 'Company', type: 'short_text', required: false, placeholder: 'Organization / company' },
  { label: 'Designation', type: 'short_text', required: false, placeholder: 'Your role or title' },
  { label: 'Age', type: 'number', required: false, validation: { min: 10, max: 120 } },
  {
    label: 'Gender',
    type: 'radio',
    required: false,
    options: ['Male', 'Female', 'Non-binary', 'Prefer not to say'],
  },
  { label: 'Address', type: 'long_text', required: false, placeholder: 'City, State, Postal Code' },
];

function buildDefaultFormFields() {
  return [
    {
      fieldId: 'full_name',
      label: 'Full Name',
      type: 'short_text',
      required: true,
      placeholder: 'Enter your full name',
      options: [],
      validation: { minLength: 2, maxLength: 100, min: null, max: null },
      order: 0,
    },
    {
      fieldId: 'email',
      label: 'Email Address',
      type: 'email',
      required: true,
      placeholder: 'you@example.com',
      options: [],
      validation: { minLength: null, maxLength: null, min: null, max: null },
      order: 1,
    },
    {
      fieldId: 'phone',
      label: 'Phone Number',
      type: 'phone',
      required: true,
      placeholder: '+91 98765 43210',
      options: [],
      validation: { minLength: null, maxLength: null, min: null, max: null },
      order: 2,
    },
  ];
}

function resolveFormFields(event) {
  if (!event || !event.formInitialized) {
    return buildDefaultFormFields();
  }
  return Array.isArray(event.formFields)
    ? [...event.formFields].sort((a, b) => (a.order || 0) - (b.order || 0))
    : [];
}

function makeFieldId(label, index, usedIds) {
  let base = String(label || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  if (!base) base = `field_${index + 1}`;
  let candidate = base;
  let counter = 2;
  while (usedIds.has(candidate)) {
    candidate = `${base}_${counter}`;
    counter += 1;
  }
  usedIds.add(candidate);
  return candidate;
}

function parseOptionalNumber(val) {
  if (val === '' || val === null || val === undefined) return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function sanitizeFormFields(rawFields) {
  if (!Array.isArray(rawFields)) {
    return { errors: ['Invalid form fields payload.'], fields: [] };
  }

  const errors = [];
  const usedIds = new Set();
  const fields = [];

  if (rawFields.length === 0) {
    errors.push('Please include at least one registration form field.');
    return { errors, fields };
  }

  rawFields.forEach((raw, idx) => {
    const label = String(raw?.label || '').trim();
    const type = String(raw?.type || '').trim();

    if (!label) {
      errors.push(`Field #${idx + 1} is missing a label.`);
      return;
    }
    if (!VALID_FIELD_TYPES.has(type)) {
      errors.push(`Field "${label}" has an unsupported field type.`);
      return;
    }

    const rawId = String(raw?.fieldId || '').trim();
    let fieldId;
    if (rawId && /^[a-z0-9_]+$/i.test(rawId) && !usedIds.has(rawId)) {
      fieldId = rawId;
      usedIds.add(fieldId);
    } else {
      fieldId = makeFieldId(label, idx, usedIds);
    }

    let options = [];
    if (OPTION_FIELD_TYPES.has(type)) {
      const rawOpts = Array.isArray(raw.options)
        ? raw.options
        : String(raw.optionsText || '')
            .split(/\r?\n|,/)
            .map((o) => o.trim());
      options = [...new Set(rawOpts.map((o) => String(o || '').trim()).filter(Boolean))];
      if (options.length === 0) {
        errors.push(`Field "${label}" (${type}) requires at least one option.`);
      }
    }

    const v = raw?.validation || {};
    const validation = {
      minLength: parseOptionalNumber(v.minLength),
      maxLength: parseOptionalNumber(v.maxLength),
      min: parseOptionalNumber(v.min),
      max: parseOptionalNumber(v.max),
    };

    if (
      validation.minLength !== null &&
      validation.maxLength !== null &&
      validation.minLength > validation.maxLength
    ) {
      errors.push(`Field "${label}": Min length cannot exceed max length.`);
    }
    if (
      validation.min !== null &&
      validation.max !== null &&
      validation.min > validation.max
    ) {
      errors.push(`Field "${label}": Min value cannot exceed max value.`);
    }

    fields.push({
      fieldId,
      label,
      type,
      required: Boolean(raw?.required),
      placeholder: String(raw?.placeholder || '').trim(),
      options,
      validation,
      order: idx,
    });
  });

  return { errors, fields };
}

/**
 * Validate a participant registration payload against an event's dynamic form fields.
 * Reusable in Step 9 registration submission.
 */
function validateSubmissionAgainstForm(formFields, submittedFieldsObj = {}) {
  const errors = [];
  const responses = [];

  for (const field of formFields) {
    const rawVal = submittedFieldsObj[field.fieldId];
    let cleanValue;

    if (field.type === 'file') {
      cleanValue = rawVal && typeof rawVal === 'object' && rawVal.filename
        ? { filename: String(rawVal.filename), originalName: String(rawVal.originalName || 'attachment') }
        : null;
      if (field.required && !cleanValue) errors.push(`${field.label} is required.`);
      responses.push({ fieldId: field.fieldId, label: field.label, type: field.type, value: cleanValue });
      continue;
    }

    if (field.type === 'checkbox') {
      const arr = Array.isArray(rawVal)
        ? rawVal
        : rawVal !== undefined && rawVal !== ''
        ? [rawVal]
        : [];
      cleanValue = arr.map((v) => String(v).trim()).filter(Boolean);

      if (field.required && cleanValue.length === 0) {
        errors.push(`${field.label} is required.`);
      }
      if (cleanValue.some((val) => !field.options.includes(val))) {
        errors.push(`${field.label} contains an invalid selection.`);
      }
    } else {
      cleanValue = rawVal !== undefined && rawVal !== null ? String(rawVal).trim() : '';

      if (field.required && !cleanValue) {
        errors.push(`${field.label} is required.`);
      } else if (cleanValue) {
        if (field.type === 'file') {
          // The uploaded file path is supplied by the upload middleware.
        } else if (field.type === 'email' && !EMAIL_REGEX.test(cleanValue)) {
          errors.push(`${field.label} must be a valid email address.`);
        } else if (field.type === 'phone' && !PHONE_REGEX.test(cleanValue)) {
          errors.push(`${field.label} must be a valid phone number.`);
        } else if (field.type === 'number') {
          const num = Number(cleanValue);
          if (!Number.isFinite(num)) {
            errors.push(`${field.label} must be a valid number.`);
          } else {
            if (field.validation?.min !== null && field.validation?.min !== undefined && num < field.validation.min) {
              errors.push(`${field.label} must be at least ${field.validation.min}.`);
            }
            if (field.validation?.max !== null && field.validation?.max !== undefined && num > field.validation.max) {
              errors.push(`${field.label} cannot exceed ${field.validation.max}.`);
            }
          }
        } else if ((field.type === 'dropdown' || field.type === 'radio') && !field.options.includes(cleanValue)) {
          errors.push(`${field.label} has an invalid option selected.`);
        } else if (field.type === 'date') {
          const dateValue = new Date(`${cleanValue}T00:00:00`);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanValue) || Number.isNaN(dateValue.getTime())) {
            errors.push(`${field.label} must be a valid date.`);
          }
        }

        if (field.type === 'short_text' || field.type === 'long_text') {
          if (field.validation?.minLength && cleanValue.length < field.validation.minLength) {
            errors.push(`${field.label} must be at least ${field.validation.minLength} characters.`);
          }
          if (field.validation?.maxLength && cleanValue.length > field.validation.maxLength) {
            errors.push(`${field.label} cannot exceed ${field.validation.maxLength} characters.`);
          }
        }
        if (['short_text', 'long_text', 'email', 'phone'].includes(field.type) && field.validation?.maxLength && cleanValue.length > field.validation.maxLength) {
          errors.push(`${field.label} cannot exceed ${field.validation.maxLength} characters.`);
        }
      }
    }

    responses.push({
      fieldId: field.fieldId,
      label: field.label,
      type: field.type,
      value: cleanValue,
    });
  }

  return { errors, responses };
}

module.exports = {
  FIELD_TYPES,
  PRESET_FIELDS,
  buildDefaultFormFields,
  resolveFormFields,
  sanitizeFormFields,
  validateSubmissionAgainstForm,
};
