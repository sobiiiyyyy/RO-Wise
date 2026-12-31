/** Display formatters shared by every screen, so dates and numbers read the same everywhere. */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const pad = (value: number): string => String(value).padStart(2, '0');

function validDate(iso: string | Date): Date | null {
  const date = iso instanceof Date ? iso : new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "01 Nov 2026" */
export function formatDate(iso: string | Date): string {
  const date = validDate(iso);
  if (!date) return '—';
  return `${pad(date.getDate())} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** "08:00 AM" */
export function formatTime(iso: string | Date): string {
  const date = validDate(iso);
  if (!date) return '—';
  const hours = date.getHours();
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const twelve = hours % 12 === 0 ? 12 : hours % 12;
  return `${pad(twelve)}:${pad(date.getMinutes())} ${suffix}`;
}

/** "01 Nov 2026 · 08:00 AM" */
export function formatDateTime(iso: string | Date): string {
  return `${formatDate(iso)} · ${formatTime(iso)}`;
}

/** "NOVEMBER 2026" — group headings in the register. */
export function formatMonthHeading(iso: string | Date): string {
  const date = validDate(iso);
  if (!date) return '—';
  return `${MONTHS_LONG[date.getMonth()]?.toUpperCase() ?? ''} ${date.getFullYear()}`;
}

/** Compact date for cards: "Nov 01, 2026". */
export function formatShortDate(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  const date = validDate(iso);
  if (!date) return '—';
  return `${MONTHS[date.getMonth()]} ${pad(date.getDate())}, ${date.getFullYear()}`;
}

/** "Oct 13" — used in stock metadata. */
export function formatDayMonth(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  const date = validDate(iso);
  if (!date) return '—';
  return `${MONTHS[date.getMonth()]} ${pad(date.getDate())}`;
}

export function formatNumber(value: number | null | undefined, maximumFractionDigits = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  try {
    return value.toLocaleString('en-US', { maximumFractionDigits });
  } catch {
    return String(Math.round(value * 10 ** maximumFractionDigits) / 10 ** maximumFractionDigits);
  }
}

/** Strips trailing zeros: 97.70 → 97.7, 28.00 → 28. */
export function formatTrimmed(value: number | null | undefined, maximumFractionDigits = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const rounded = Number(value.toFixed(maximumFractionDigits));
  return formatNumber(rounded, maximumFractionDigits);
}

/** "Bilal Ahmed" → "BA" for avatar tiles. */
export function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return `${first}${last}`.toUpperCase() || '?';
}

export function greetingFor(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}
