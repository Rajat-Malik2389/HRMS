/** Display helpers used across pages. */

/** 48000 → "₹48,000" (Indian digit grouping). */
export const inr = (n: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);

/** "2026-12-03" → "3 Dec 2026". Parsed as UTC so the day never shifts. */
export const formatDate = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** "2026-12-03" → "Wed 3" for chart axes. */
export const shortDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', timeZone: 'UTC' });

/** ISO timestamp → "9:41 am" in the browser's time zone. */
export const formatTime = (iso?: string) =>
  iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '—';

/** 505 minutes → "8h 25m". */
export const formatMinutes = (min: number) => `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m`;

/** "2026-11" → "November 2026". */
export const monthLabel = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Current month as "YYYY-MM" in the browser's time zone. */
export const currentMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/** Today as "YYYY-MM-DD" in the browser's time zone. */
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const initials = (name: string) =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');

export const ROLE_LABEL = { admin: 'Admin', hr: 'HR', manager: 'Manager', employee: 'Employee' } as const;
export const LEAVE_LABEL = { casual: 'Casual', sick: 'Sick', earned: 'Earned', unpaid: 'Unpaid' } as const;
