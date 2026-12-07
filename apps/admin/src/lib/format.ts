const tz = 'Europe/Brussels';

export const dateHeure = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('fr-BE', { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

export const date = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('fr-BE', { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

export const heure = (iso: string) => new Date(iso).toLocaleTimeString('fr-BE', { timeZone: tz, hour: '2-digit', minute: '2-digit' });

/** "2026-12-31" for <input type="date"> from an ISO instant. */
export const versInputDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('sv-SE', { timeZone: tz }) : '');

/** <input type="date"> value -> ISO at noon UTC (no day shift), or null. */
export const depuisInputDate = (v: string) => (v ? `${v}T12:00:00.000Z` : null);

export function depuis(iso: string, now = Date.now()) {
  const min = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
}

/** SVG markup -> data URL for an <img> (no markup injected in the page). */
export const svgDataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
