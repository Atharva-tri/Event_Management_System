const FIXED_HEADERS = ['Registration ID', 'Name', 'Email', 'Phone', 'Ticket Category', 'Registered At'];

function csvCell(value) {
  let text = String(value == null ? '' : value);
  // Prevent spreadsheet formula execution while retaining ordinary text values.
  if (/^[\s]*[=+@]/.test(text) || /^[\s]*-/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function displayAnswer(answer) {
  if (answer?.type === 'file') {
    return answer.value?.originalName ? `File: ${answer.value.originalName}` : '';
  }
  if (Array.isArray(answer?.value)) return answer.value.join('; ');
  return answer?.value == null ? '' : answer.value;
}

function buildRegistrationCsv(registrations = []) {
  const responseColumns = [];
  const columnByFieldId = new Map();
  const labelCounts = new Map();

  for (const registration of registrations) {
    for (const answer of registration.responses || []) {
      const key = answer.fieldId || `label:${answer.label || 'Response'}`;
      if (columnByFieldId.has(key)) continue;
      const label = String(answer.label || 'Response');
      const count = (labelCounts.get(label) || 0) + 1;
      labelCounts.set(label, count);
      const column = { key, header: count === 1 ? label : `${label} (${count})` };
      responseColumns.push(column);
      columnByFieldId.set(key, column);
    }
  }

  const headers = [...FIXED_HEADERS, ...responseColumns.map((column) => column.header)];
  const rows = registrations.map((registration) => {
    const values = new Map((registration.responses || []).map((answer) => [
      answer.fieldId || `label:${answer.label || 'Response'}`,
      displayAnswer(answer),
    ]));
    const registeredAt = registration.createdAt ? new Date(registration.createdAt).toISOString() : '';
    return [
      registration.registrationId,
      registration.participantName,
      registration.participantEmail,
      registration.participantPhone,
      registration.ticketCategoryName,
      registeredAt,
      ...responseColumns.map((column) => values.get(column.key) ?? ''),
    ];
  });

  return [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}

module.exports = { buildRegistrationCsv, csvCell };
