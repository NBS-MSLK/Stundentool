// Geräte, die über das Buchungssystem gebucht werden können (Kategorienamen aus dem Inventar).
export const BOOKABLE_CATEGORIES = [
  '3D-Drucker',
  'Resin 3D-Drucker',
  'Große CNC-Maschine',
  'Kleine CNC-Maschine',
  'Handgeführte CNC',
  'Lasercutter',
  'EufyMake e1 UV Drucker',
] as const;

export const MAX_ADVANCE_DAYS = 14;
export const MAX_ACTIVE_BOOKINGS_PER_USER = 2;
