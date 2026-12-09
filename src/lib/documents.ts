import path from 'node:path';
import {uploadRoot} from './forum';
// Dokument-PDFs liegen im Unterordner des Forum-Upload-Verzeichnisses:
// gleiches persistentes Volume und automatisch im Nächtbackup erfasst,
// denn backup.ts durchläuft uploadRoot() rekursiv. Ohne dauerhaft konfiguriertes
// Volume verweigert uploadRoot() den Zugriff (fail-closed wie beim Forum).
export function documentsRoot(): string {
 return path.join(/* turbopackIgnore: true */ uploadRoot(), 'documents');
}
export function isValidPdfKey(pdfKey: string | null): pdfKey is string {
 return !!pdfKey && /^[a-f0-9-]+\.pdf$/.test(pdfKey);
}