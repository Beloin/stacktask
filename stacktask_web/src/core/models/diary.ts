export interface DiaryEntry {
  id: string;
  day: string;
  content: string;
  created_at: string;
  updated_at: string | null;
  deleted_at: string | null;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function parseDay(day: string): [number, number, number] {
  const [y, m, d] = day.split('-').map(Number);
  return [y, m, d];
}

export function formatLocalDay(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function shiftLocalDay(day: string, delta: number): string {
  const [y, m, d] = parseDay(day);
  return formatLocalDay(new Date(y, m - 1, d + delta));
}

export function dayLabel(day: string): string {
  const today = formatLocalDay(new Date());
  if (day === today) return 'Today';
  if (day === shiftLocalDay(today, -1)) return 'Yesterday';
  const [y, m, d] = parseDay(day);
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
    .format(new Date(y, m - 1, d));
}

export function isValidDay(day: string): boolean {
  if (!DAY_RE.test(day)) return false;
  const [y, m, d] = parseDay(day);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}
