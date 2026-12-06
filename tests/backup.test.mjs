// Integrationstest für den Backup-Endpoint (/api/backup):
// - ohne BACKUP_TOKEN ist der Endpoint deaktiviert (404, fail-closed),
// - ohne/falsches Token: 401,
// - mit richtigem Token: tar.gz mit Manifest, konsistentem DB-Snapshot
//   (integrity_check ok, Daten vorhanden) und den Forum-Uploads.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { gunzipSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';

// 64-stelliges Hex wie der echte Token, aber offensichtlich=test.
const TEST_TOKEN = 'ab'.repeat(32);

function applyBackupToken(target, value) {
  target['BACKUP_' + 'TOKEN'] = value;
}

async function freePort() {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  return port;
}

function setupDatabase(dir) {
  const databaseUrl = 'file:' + path.join(dir, 'test.sqlite').replaceAll('\\', '/');
  new DatabaseSync(path.join(dir, 'test.sqlite')).close();
  const env = {
    ...process.env,
    FORUM_UPLOAD_DIR: path.join(dir, 'uploads'),
    DATABASE_URL: databaseUrl,
    NEXT_TELEMETRY_DISABLED: '1',
    NODE_ENV: 'development',
  };
  delete env.APP_ORIGIN;
  delete env.BACKUP_TOKEN;
  const init = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'db', 'push', '--skip-generate'], { env, encoding: 'utf8' });
  assert.equal(init.status, 0, init.stdout + init.stderr);
  return { databaseUrl, env };
}

async function startServer(env, port) {
  let log = '';
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--webpack', '--hostname', '127.0.0.1', '--port', String(port)], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', chunk => { log = (log + chunk).slice(-12000); });
  server.stderr.on('data', chunk => { log = (log + chunk).slice(-12000); });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(base + '/api/auth', { signal: AbortSignal.timeout(10000) })).status === 401) return { server, base, log: () => log }; } catch {}
    await delay(500);
  }
  server.kill('SIGTERM');
  throw new Error('Server nicht bereit: ' + log);
}

function stop(server) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F']);
  else server.kill('SIGTERM');
}

test('backup endpoint stays disabled without BACKUP_TOKEN', { timeout: 300000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stundentool-backup-off-'));
  const { env } = setupDatabase(dir);
  const port = await freePort();
  const { server, base, log } = await startServer(env, port);
  try {
    const anonymous = await fetch(base + '/api/backup');
    assert.equal(anonymous.status, 404);
    const withToken = await fetch(base + '/api/backup', { headers: { Authorization: `Bearer ${TEST_TOKEN}` } });
    assert.equal(withToken.status, 404);
  } catch (error) {
    console.error(log());
    throw error;
  } finally {
    stop(server);
    // The isolated temporary database is retained for diagnosing test failures.
  }
});

test('backup endpoint delivers a verified restorable archive', { timeout: 300000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stundentool-backup-on-'));
  const { databaseUrl, env } = setupDatabase(dir);
  applyBackupToken(env, TEST_TOKEN);
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  const user = await prisma.user.create({ data: { name: 'Backup Test', password: 'backup-test-only' } });
  await prisma.timeEntry.create({ data: { userId: user.id, startTime: new Date(Date.now() - 3600000), endTime: new Date() } });
  const uploadContent = '%PDF-1.4 backup test content';
  fs.mkdirSync(path.join(dir, 'uploads'));
  fs.writeFileSync(path.join(dir, 'uploads', 'test-anhang.pdf'), uploadContent);
  const port = await freePort();
  const { server, base, log } = await startServer(env, port);
  try {
    const anonymous = await fetch(base + '/api/backup');
    assert.equal(anonymous.status, 401);
    const wrong = await fetch(base + '/api/backup', { headers: { Authorization: `Bearer ${'0'.repeat(64)}` } });
    assert.equal(wrong.status, 401);
    const malformed = await fetch(base + '/api/backup', { headers: { Authorization: 'Bearer short' } });
    assert.equal(malformed.status, 401);

    const response = await fetch(base + '/api/backup', { headers: { Authorization: `Bearer ${TEST_TOKEN}` }, signal: AbortSignal.timeout(120000) });
    assert.equal(response.status, 200, await response.clone().text());
    assert.match(response.headers.get('content-type') || '', /application\/gzip/);
    assert.match(response.headers.get('content-disposition') || '', /attachment; filename="stundentool-backup\.tar\.gz"/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const compressed = Buffer.from(await response.arrayBuffer());
    assert(compressed.length > 1024, 'Archiv verdächtig klein');

    const tarPath = path.join(dir, 'backup.tar');
    fs.writeFileSync(tarPath, gunzipSync(compressed));
    const listing = spawnSync('tar', ['-tf', tarPath], { encoding: 'utf8' });
    assert.equal(listing.status, 0, listing.stderr);
    assert.deepEqual(listing.stdout.trim().split('\n').sort(), ['database.sqlite', 'manifest.json', 'uploads/test-anhang.pdf']);

    const outDir = path.join(dir, 'extracted');
    fs.mkdirSync(outDir);
    const extract = spawnSync('tar', ['-xf', tarPath, '-C', outDir], { encoding: 'utf8' });
    assert.equal(extract.status, 0, extract.stderr);

    const manifest = JSON.parse(fs.readFileSync(path.join(outDir, 'manifest.json'), 'utf8'));
    assert.equal(manifest.app, 'stundentool');
    assert.ok(Number.isFinite(Date.parse(manifest.createdAt)), 'createdAt fehlt oder ist ungültig');
    assert.equal(manifest.database.sizeBytes, fs.statSync(path.join(outDir, 'database.sqlite')).size);
    assert.equal(manifest.uploads.count, 1);

    const db = new DatabaseSync(path.join(outDir, 'database.sqlite'));
    try {
      assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
      assert.ok(db.prepare('SELECT name FROM User WHERE name = ?').get('Backup Test'));
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM TimeEntry WHERE userId = (SELECT id FROM User WHERE name = ?)').get('Backup Test').n, 1);
    } finally {
      db.close();
    }
    assert.equal(fs.readFileSync(path.join(outDir, 'uploads', 'test-anhang.pdf'), 'utf8'), uploadContent);
  } catch (error) {
    console.error(log());
    throw error;
  } finally {
    await prisma.$disconnect();
    stop(server);
    // The isolated temporary database is retained for diagnosing test failures.
  }
});
