import path from 'node:path';
import {uploadRoot} from './forum';
// Vorstand-PDFs liegen im Unterordner des Forum-Upload-Verzeichnisses:
// gleiches persistentes Volume und automatisch im Nächtbackup erfasst,
// denn backup.ts durchläuft uploadRoot() rekursiv. Ohne dauerhaft konfiguriertes
// Volume verweigert uploadRoot() den Zugriff (fail-closed wie beim Forum).
export function vorstandDocsRoot(): string {
  return path.join(/* turbopackIgnore: true */ uploadRoot(), 'vorstand-docs');
}