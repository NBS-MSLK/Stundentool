import { NextResponse } from 'next/server';
import { AccessError } from '@/lib/api-access';
import { backupAuthorized, createBackupResponse } from '@/lib/backup';

export const dynamic = 'force-dynamic';

// Maschinen-zu-Maschinen-Endpoint für die nächtliche Sicherung auf dem
// Makerspace-Mac. Absicherung über ein Bearer-Token aus der Railway-Variable
// BACKUP_TOKEN, nicht über eine Session: Der Cron-Job hat kein Login.
// Ohne gesetzte Variable ist der Endpoint deaktiviert (404 = fail-closed).
export const GET = async (request: Request): Promise<Response> => {
  try {
    if (!process.env.BACKUP_TOKEN) throw new AccessError(404, 'Backup ist nicht aktiviert.');
    if (!backupAuthorized(request)) throw new AccessError(401, 'Ungültiges Backup-Token.');
    return await createBackupResponse();
  } catch (error) {
    if (error instanceof AccessError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    console.error('Backup fehlgeschlagen');
    return NextResponse.json({ error: 'Interner Fehler.' }, { status: 500 });
  }
};
