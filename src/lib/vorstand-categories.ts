// Statuse und Labels des Vorstandsbereichs. Reines Datenmodul ohne
// Node-Importe, damit es von API und Oberfläche gemeinsam genutzt werden
// kann (Muster: document-categories.ts / event-categories.ts).
export const FUNDING_STATUSES = {
  IDEA: 'Idee',
  PLANNED: 'In Planung',
  SUBMITTED: 'Eingereicht',
  APPROVED: 'Bewilligt',
  REJECTED: 'Abgelehnt',
  DISBURSED: 'Ausbezahlt',
} as const;
export type FundingStatusValue = keyof typeof FUNDING_STATUSES;

export const PROJECT_STATUSES = {
  IDEA: 'Idee',
  PLANNING: 'In Planung',
  ACTIVE: 'Aktiv',
  PAUSED: 'Pausiert',
  DONE: 'Abgeschlossen',
} as const;
export type ProjectStatusValue = keyof typeof PROJECT_STATUSES;

export const WORKSHOP_STATUSES = {
  IDEA: 'Idee',
  PLANNING: 'In Planung',
  CONFIRMED: 'Bestätigt',
  DONE: 'Durchgeführt',
  CANCELLED: 'Abgesagt',
} as const;
export type WorkshopStatusValue = keyof typeof WORKSHOP_STATUSES;

export function isFundingStatus(value: unknown): value is FundingStatusValue {
  return typeof value === 'string' && Object.hasOwn(FUNDING_STATUSES, value);
}
export function isProjectStatus(value: unknown): value is ProjectStatusValue {
  return typeof value === 'string' && Object.hasOwn(PROJECT_STATUSES, value);
}
export function isWorkshopStatus(value: unknown): value is WorkshopStatusValue {
  return typeof value === 'string' && Object.hasOwn(WORKSHOP_STATUSES, value);
}

// Leerer Wert wird als „kein Datum" behandelt; sonst striktes ISO-Datum.
export function normalizeDate(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  if (!text) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || !Number.isFinite(Date.parse(text)) || new Date(text).toISOString().slice(0, 10) !== text) return null;
  return text;
}

export function normalizeOptionalNumber(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

// Strikte Zahl für API-Felder (Beträge, Kapazität): wirft statt zu schlucken.
export function requireOptionalNumber(value: unknown, label: string, integer = false): number | null {
  if (value === undefined || value === null || value === '') return null;
  const num = typeof value === 'string' ? Number(value.replace(',', '.')) : Number(value);
  if (!Number.isFinite(num) || num < 0 || (integer && !Number.isInteger(num))) throw new TypeError(`${label}: erwartete Zahl`);
  return num;
}

// Nur http(s)-URLs, maximal 500 Zeichen (Feldgrenze wie text() im API-Layer).
export function normalizeUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text || text.length > 500) return null;
  try {
    const url = new URL(text);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.toString();
  } catch {
    return null;
  }
}