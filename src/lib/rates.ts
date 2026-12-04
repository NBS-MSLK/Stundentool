// Gebühren nach Beitrags- und Gebührenordnung (Mitglieder), minütlich abgerechnet.
export const MEMBER_RATES_PER_HOUR: Record<string, number> = {
  '3D-Drucker': 1,
  'Resin 3D-Drucker': 1,
  'Große CNC-Maschine': 5,
  'Kleine CNC-Maschine': 5,
  'Handgeführte CNC': 5,
  'Lasercutter': 15,
  'EufyMake e1 UV Drucker': 15,
};

export const UV_INK_PRICE_PER_ML = 0.5; // 10 ml Tinte = 5 €

const UV_CATEGORY = 'EufyMake e1 UV Drucker';

export function memberRatePerHour(categoryName: string | null | undefined): number {
  return (categoryName && MEMBER_RATES_PER_HOUR[categoryName]) || 0;
}

export function isUVCategory(categoryName: string | null | undefined): boolean {
  return categoryName === UV_CATEGORY;
}

// Abrechnungsbasis: UV-Drucker über Tinte, wenn gemeldet; sonst Zeit (Mitglieder).
export function bookingCost(categoryName: string | null | undefined, start: Date, end: Date, actualEndTime: Date | null, inkMl: number | null): number {
  const effEnd = actualEndTime || end;
  const minutes = Math.max(0, Math.round((effEnd.getTime() - start.getTime()) / 60000));
  if (isUVCategory(categoryName) && inkMl && inkMl > 0) {
    return Math.round(inkMl * UV_INK_PRICE_PER_ML * 100) / 100;
  }
  const rate = memberRatePerHour(categoryName);
  return Math.round((minutes / 60) * rate * 100) / 100;
}

export function bookingMinutes(start: Date, end: Date, actualEndTime: Date | null): number {
  const effEnd = actualEndTime || end;
  return Math.max(0, Math.round((effEnd.getTime() - start.getTime()) / 60000));
}
