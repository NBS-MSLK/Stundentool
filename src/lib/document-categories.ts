// Kategorien des Dokumentenbereichs. Reines Datenmodul ohne Node-Importe,
// damit es von API und Oberfläche gemeinsam genutzt werden kann.
export const DOCUMENT_CATEGORIES = ['ORDUNGEN', 'VERSAMMLUNGEN', 'FORMULARE', 'ARCHIV'] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];
export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
 ORDUNGEN: 'Ordnungen & Satzungen',
 VERSAMMLUNGEN: 'Versammlungen',
 FORMULARE: 'Formulare',
 ARCHIV: 'Archiv',
};
export function isDocumentCategory(value: unknown): value is DocumentCategory {
 return typeof value === 'string' && (DOCUMENT_CATEGORIES as readonly string[]).includes(value);
}