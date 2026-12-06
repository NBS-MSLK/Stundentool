// Nächtliche Sicherung der Stundentool-Daten auf dem Makerspace-Mac.
// Der Endpoint liefert ein tar.gz mit:
//   - database.sqlite: konsistenter Snapshot per "VACUUM INTO" (läuft trotz
//     laufender Schreibvorgänge der App und vereinigt die WAL zurück),
//   - manifest.json: Zeitstempel, Größen, Zählungen für die Restore-Prüfung,
//   - uploads/: die Forum-PDFe aus dem Upload-Verzeichnis.
// Absicherung über ein Bearer-Token aus BACKUP_TOKEN (Railway-Variable);
// ohne gesetzte Variable ist der Endpoint deaktiviert (404).
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream, readFileSync } from 'node:fs';
import { readdir, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import prisma from './prisma';
import { uploadRoot } from './forum';

const BLOCK = 512;

export function backupAuthorized(request: Request): boolean {
  const expected = process.env.BACKUP_TOKEN;
  if (!expected) return false;
  const match = /^Bearer (\S{16,256})$/.exec(request.headers.get('authorization') ?? '');
  if (!match) return false;
  const provided = Buffer.from(match[1], 'utf8');
  const secret = Buffer.from(expected, 'utf8');
  return provided.length === secret.length && timingSafeEqual(provided, secret);
}

// Minimaler ustar-Schreiber: nur reguläre Dateien, feste Pfade, keine Namen
// mit Steuerzeichen. Genug für ein Reproduzierbarkeits-Backup ohne Zusatzlib.
function tarHeader(name: string, size: number, mtimeMs: number): Buffer {
  if (Buffer.byteLength(name, 'utf8') > 100) throw new Error('backup: Dateiname zu lang');
  const header = Buffer.alloc(BLOCK);
  header.write(name, 0, 100, 'utf8');
  header.write('000644\0', 100, 8, 'ascii');
  header.write('0000000\0', 108, 8, 'ascii');
  header.write('0000000\0', 116, 8, 'ascii');
  header.write(size.toString(8).padStart(11, '0') + '\0', 124, 12, 'ascii');
  header.write(Math.floor(mtimeMs / 1000).toString(8).padStart(11, '0') + '\0', 136, 12, 'ascii');
  header.write('        ', 148, 8, 'ascii'); // Checksummenplatzhalter (8 Leerzeichen)
  header.write('0', 156, 1, 'ascii'); // typeflag: reguläre Datei
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  let sum = 0;
  for (const byte of header) sum += byte;
  header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');
  return header;
}

async function* fileBlocks(file: string): AsyncGenerator<Buffer> {
  const stream = createReadStream(file);
  let carry: Buffer = Buffer.alloc(0);
  try {
    for await (const chunk of stream) {
      const data = chunk as Buffer;
      carry = carry.length ? Buffer.concat([carry, data]) : data;
      const usable = carry.length - (carry.length % BLOCK);
      if (usable > 0) {
        yield carry.subarray(0, usable);
        carry = carry.subarray(usable);
      }
    }
  } finally {
    stream.destroy();
  }
  if (carry.length) yield Buffer.concat([carry, Buffer.alloc(BLOCK - carry.length)]);
}

type Entry = { name: string; file?: string; data?: Buffer };

async function* tarEntries(entries: Entry[]): AsyncGenerator<Buffer> {
  for (const entry of entries) {
    if (entry.file !== undefined) {
      const fileStat = await stat(entry.file);
      yield tarHeader(entry.name, fileStat.size, fileStat.mtimeMs);
      yield* fileBlocks(entry.file);
    } else {
      const data = entry.data ?? Buffer.alloc(0);
      yield tarHeader(entry.name, data.length, Date.now());
      yield data;
      const pad = (BLOCK - (data.length % BLOCK)) % BLOCK;
      if (pad) yield Buffer.alloc(pad);
    }
  }
  yield Buffer.alloc(BLOCK * 2); // Archivende: zwei Nullblöcke
}

async function listUploads(): Promise<{ abs: string; rel: string; size: number }[]> {
  const root = uploadRoot();
  const result: { abs: string; rel: string; size: number }[] = [];
  async function walk(dir: string, prefix: string) {
    let dirents;
    try {
      dirents = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; // noch keine Uploads
      throw error;
    }
    for (const dirent of dirents) {
      if (dirent.isSymbolicLink()) continue;
      const abs = path.join(dir, dirent.name);
      if (dirent.isDirectory()) {
        await walk(abs, prefix + dirent.name + '/');
      } else if (dirent.isFile()) {
        const rel = prefix + dirent.name;
        if (rel.length > 95) throw new Error('backup: Upload-Pfad zu lang');
        const fileStat = await stat(abs);
        result.push({ abs, rel, size: fileStat.size });
      }
    }
  }
  await walk(root, '');
  result.sort((a, b) => (a.rel < b.rel ? -1 : 1));
  return result;
}

function appVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'));
    return typeof pkg.version === 'string' ? pkg.version : 'unbekannt';
  } catch {
    return 'unbekannt';
  }
}

export async function createBackupResponse(): Promise<Response> {
  const snapshot = path.join(os.tmpdir(), `stundentool-backup-${randomUUID()}.sqlite`);
  const archive = path.join(os.tmpdir(), `stundentool-backup-${randomUUID()}.tar.gz`);
  try {
    // Konsistenter Snapshot trotz laufender Schreibvorgänge der App.
    await prisma.$executeRawUnsafe(`VACUUM INTO '${snapshot}'`);
    const snapshotStat = await stat(snapshot);
    const uploads = await listUploads();
    const manifest = {
      app: 'stundentool',
      version: appVersion(),
      createdAt: new Date().toISOString(),
      database: { name: 'database.sqlite', sizeBytes: snapshotStat.size },
      uploads: {
        count: uploads.length,
        totalBytes: uploads.reduce((sum, upload) => sum + upload.size, 0),
      },
    };
    const entries: Entry[] = [
      { name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2) + '\n', 'utf8') },
      { name: 'database.sqlite', file: snapshot },
      ...uploads.map(upload => ({ name: `uploads/${upload.rel}`, file: upload.abs })),
    ];
    // Erst auf Platte bauen (/temp), dann ausliefern: Fehler vor dem Senden
    // der Headers werden als sauberes JSON beantwortet und der Speicher bleibt frei.
    await pipeline(Readable.from(tarEntries(entries)), createGzip(), createWriteStream(archive));
    const archiveStat = await stat(archive);
    const stream = createReadStream(archive);
    const cleanup = () => {
      void rm(snapshot, { force: true }).catch(() => {});
      void rm(archive, { force: true }).catch(() => {});
    };
    stream.once('close', cleanup);
    stream.once('error', cleanup);
    // Cast: Readable.toWeb liefert den stream/web-Typ, Response erwartet den globalen.
    return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
      headers: {
        'Content-Type': 'application/gzip',
        'Content-Disposition': 'attachment; filename="stundentool-backup.tar.gz"',
        'Content-Length': String(archiveStat.size),
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    await rm(snapshot, { force: true }).catch(() => {});
    await rm(archive, { force: true }).catch(() => {});
    throw error;
  }
}
