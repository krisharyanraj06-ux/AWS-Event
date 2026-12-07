import type { EventFeedback, Suggestion } from '../types';

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) and applies RFC 4180 CSV escaping.
 */
export function escapeCsvCell(value: unknown): string {
  let str = value == null ? '' : String(value);
  str = str.replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildSuggestionsCsv(suggestions: Suggestion[]): string {
  const headers = [
    'ID',
    'Submitted At',
    'Status',
    'Category',
    'Name',
    'Team Name',
    'Message',
    'Admin Notes',
  ];

  const rows = suggestions.map((item) => [
    escapeCsvCell(item.id),
    escapeCsvCell(item.createdAt ? item.createdAt.toISOString() : ''),
    escapeCsvCell(item.status),
    escapeCsvCell(item.category),
    escapeCsvCell(item.name || 'Anonymous'),
    escapeCsvCell(item.teamName || '—'),
    escapeCsvCell(item.message),
    escapeCsvCell(item.adminNotes || ''),
  ]);

  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}

export function buildFeedbackCsv(items: EventFeedback[]): string {
  const headers = [
    'ID',
    'Submitted At',
    'Status',
    'Overall (1-5)',
    'Organization (1-5)',
    'Learning (1-5)',
    'Anonymous',
    'Name',
    'Team Name',
    'Liked Most',
    'Should Improve',
    'Additional Suggestions',
    'Admin Notes',
  ];

  const rows = items.map((item) => {
    const anon = item.isAnonymous || (!item.name.trim() && !item.teamName.trim());
    return [
      escapeCsvCell(item.id),
      escapeCsvCell(item.createdAt ? item.createdAt.toISOString() : ''),
      escapeCsvCell(item.status),
      escapeCsvCell(item.overallRating),
      escapeCsvCell(item.organizationRating),
      escapeCsvCell(item.learningRating),
      escapeCsvCell(anon ? 'Yes' : 'No'),
      escapeCsvCell(anon ? 'Anonymous' : item.name || 'Anonymous'),
      escapeCsvCell(anon ? '—' : item.teamName || '—'),
      escapeCsvCell(item.likedMost),
      escapeCsvCell(item.shouldImprove),
      escapeCsvCell(item.additionalSuggestions || ''),
      escapeCsvCell(item.adminNotes || ''),
    ];
  });

  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
