import test from 'node:test';
import { verifyPassword } from '../src/lib/password.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient } from '@prisma/client';
import { inventoryStatements } from '../scripts/inventory-schema.mjs';
import { equipmentBudgetTotals, purchasedGroups } from '../src/lib/equipment-budget.ts';
import { randomUUID } from 'node:crypto';

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]);
}
// bewusst öffentliche Endpoints: liefern ausschließlich anonymisierte Daten ohne
// Personenbezug (z. B. Geräte-Verfügbarkeit für die öffentliche Website) und
// nutzen daher absichtlich KEIN secureRoute. Neue Routen gehören hier NICHT rein.
const PUBLIC_ROUTES = new Set([path.join('src', 'app', 'api', 'booking-status', 'route.ts')]);

const routes = files('src/app/api').filter(f => f.endsWith('route.ts') && !f.endsWith(path.join('auth', 'route.ts'))).flatMap(file => {
  const code = fs.readFileSync(file, 'utf8');
  if (!PUBLIC_ROUTES.has(file)) assert(!/export async function (GET|POST|PUT|DELETE)/.test(code), `${file} has an unprotected handler`);
  return [...code.matchAll(/export const (GET|POST|PUT|DELETE) = secureRoute\("([^"]+)"/g)].map(([, method, route]) => ({ method, route }));
});

test('session and API access integration', { timeout: 300000 }, async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stundentool-security-'));
  const databaseUrl = 'file:' + path.join(dir, 'test.sqlite').replaceAll('\\', '/');
  new DatabaseSync(path.join(dir, 'test.sqlite')).close();
  const production = process.env.SECURITY_TEST_MODE === 'production';
  const env = { ...process.env, FORUM_UPLOAD_DIR: path.join(dir, 'uploads'), DATABASE_URL: databaseUrl, NEXT_TELEMETRY_DISABLED: '1', NODE_ENV: production ? 'production' : 'development' };
  delete env.APP_ORIGIN;
  const init = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'db', 'push', '--skip-generate'], { env, encoding: 'utf8' });
  assert.equal(init.status, 0, init.stdout + init.stderr);
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  for (const sql of inventoryStatements) await prisma.$executeRawUnsafe(sql);
  const admin = await prisma.user.create({ data: { name: 'Test Admin', password: 'admin-test-only', role: 'ADMIN' } });
  const alice = await prisma.user.create({ data: { name: 'Test Alice', password: 'alice-test-only' } });
  const bob = await prisma.user.create({ data: { name: 'Test Bob', password: 'bob-test-only' } });
  const blank = await prisma.user.create({ data: { name: 'Test Unactivated' } });
  const named = await prisma.user.create({ data: { name: 'Nils Beinke-Schulte', password: 'named-test-only', role: 'USER' } });
  const entry = await prisma.timeEntry.create({ data: { userId: bob.id, startTime: new Date(Date.now() - 3600000), endTime: new Date(), isConfirmed: true } });
  const aliceEntry = await prisma.timeEntry.create({ data: { userId: alice.id, startTime: new Date(Date.now() - 3600000), endTime: new Date() } });
  const task = await prisma.task.create({ data: { title: 'Bob task', creatorId: bob.id, creatorName: bob.name, steps: { create: { description: 'Step' } }, materials: { create: { name: 'Material' } } }, include: { steps: true, materials: true } });
  const aliceTask = await prisma.task.create({ data: { title: 'Alice task', creatorId: alice.id, creatorName: alice.name } });
  const category = await prisma.equipmentCategory.create({ data: { title: 'Bob category', creatorId: bob.id } });
  const suggestion = await prisma.equipmentSuggestion.create({ data: { categoryId: category.id, title: 'Bob suggestion', creatorId: bob.id, creatorName: bob.name, materials: { create: { name: 'Material' } } }, include: { materials: true } });
  const migration = spawnSync(process.execPath, ['scripts/migrate-passwords.mjs'], { env, encoding: 'utf8' });
  assert.equal(migration.status, 0, migration.stdout + migration.stderr);
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  // Override deployment origins loaded from .env in this isolated local server.
  env.APP_ORIGIN = base;
  let log = '';
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', ...(production ? ['start'] : ['dev', '--webpack']), '--hostname', '127.0.0.1', '--port', String(port)], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', chunk => { log = (log + chunk).slice(-12000); });
  server.stderr.on('data', chunk => { log = (log + chunk).slice(-12000); });
  async function request(url, { method = 'GET', cookie, body, origin = base, contentType = 'application/json' } = {}) {
    const headers = { Origin: origin };
    if (cookie) headers.Cookie = cookie;
    if (body !== undefined) headers['Content-Type'] = contentType;
    return fetch(base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  }
  async function login(user, password) {
    const response = await request('/api/auth', { method: 'POST', body: { name: user.name, password } });
    assert.equal(response.status, 200, await response.clone().text());
    const data = await response.json();
    assert(!('password' in data.user));
    assert(!('passwordHash' in data.user));
    const cookie = response.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=lax/i);
    return cookie.split(';')[0];
  }
  try {
    let ready = false;
    for (let i = 0; i < 120; i++) {
      try { if ((await fetch(base + '/api/auth', {signal: AbortSignal.timeout(10000)})).status === 401) { ready = true; break; } } catch {}
      await delay(500);
    }
    assert(ready, log);
    let a = await login(alice, 'alice-test-only');
    const b = await login(bob, 'bob-test-only');
    const root = await login(admin, 'admin-test-only');

    await t.test('recent forum topics include replies, exclude hidden activity and expose only summary fields', async () => {
      const ids = [];
      try {
        for (let index = 0; index < 4; index++) {
          const date = new Date(`2030-01-0${index + 1}T12:00:00Z`);
          const topic = await prisma.forumTopic.create({ data: { title: 'Recent ' + index, description: 'Private body', authorId: admin.id, createdAt: date, updatedAt: date } });
          ids.push(topic.id);
        }
        await prisma.forumComment.create({ data: { topicId: ids[0], userId: alice.id, content: 'Visible reply', createdAt: new Date('2030-02-01'), updatedAt: new Date('2030-02-01') } });
        await prisma.forumComment.create({ data: { topicId: ids[1], userId: bob.id, content: 'Hidden reply', hiddenAt: new Date(), createdAt: new Date('2030-03-01'), updatedAt: new Date('2030-03-01') } });
        assert.equal((await request('/api/forum?recent=true')).status, 401);
        const response = await request('/api/forum?recent=true', { cookie: a });
        assert.equal(response.status, 200);
        const { topics } = await response.json();
        assert.deepEqual(topics.map(topic => topic.id), [ids[0], ids[3], ids[2]]);
        assert.equal(topics[0].authorName, alice.name);
        assert.equal(topics[0].activity, 'Kommentar');
        assert.equal(topics[1].authorName, admin.name);
        assert.deepEqual(Object.keys(topics[0]).sort(), ['activity', 'authorName', 'commentId', 'id', 'lastActivityAt', 'title']);
      } finally {
        await prisma.forumTopic.deleteMany({ where: { id: { in: ids } } });
      }
    });

    await t.test('general events require admin writes and validate dates', async () => {
      const body = { title: 'Offene Werkstatt', date: '2027-03-15', time: '18:30', location: 'MakerSpace', description: 'Alle willkommen', category: 'WORK' };
      assert.equal((await request('/api/events', { method: 'POST', cookie: root, body: { ...body, category: 'INVALID' } })).status, 400);
      assert.equal((await request('/api/events', { method: 'POST', cookie: a, body })).status, 403);
      assert.equal((await request('/api/events', { method: 'POST', cookie: root, body: { ...body, date: '2027-02-30' } })).status, 400);
      assert.equal((await request('/api/events', { method: 'POST', cookie: root, body: { ...body, time: '25:00' } })).status, 400);
      const created = await request('/api/events', { method: 'POST', cookie: root, body });
      assert.equal(created.status, 201, await created.clone().text());
      const { event } = await created.json();
      assert.equal(event.category, 'WORK');
      assert.equal((await (await request('/api/events', { cookie: a })).json()).events[0].id, event.id);
      assert.equal((await request('/api/events', { method: 'PUT', cookie: a, body: { ...body, id: event.id } })).status, 403);
      assert.equal((await request('/api/events', { method: 'PUT', cookie: root, body: { ...body, id: event.id, title: 'Neuer Titel', category: 'MEETING' } })).status, 200);
      assert.equal((await (await request('/api/events', { cookie: a })).json()).events[0].category, 'MEETING');
      assert.equal((await (await request('/api/events', { cookie: a })).json()).events[0].title, 'Neuer Titel');
      assert.equal((await request('/api/events', { method: 'DELETE', cookie: a, body: { id: event.id } })).status, 403);
      assert.equal((await request('/api/events', { method: 'DELETE', cookie: root, body: { id: event.id } })).status, 200);
      assert.equal((await request('/api/events', { method: 'DELETE', cookie: root, body: { id: event.id } })).status, 404);
    });


    await t.test('forum uploads, ownership, replies and moderation are protected', async () => {
      const makeForm = () => { const form = new FormData(); form.set('title', 'Forum test'); form.set('description', 'Discussion'); form.set('pdf', new Blob(['%PDF-1.4\n%%EOF'], {type:'application/pdf'}), 'test.pdf'); return form; };
      const upload = cookie => fetch(base+'/api/forum', {method:'POST',headers:{Origin:base,...(cookie?{Cookie:cookie}:{})},body:makeForm()});
      assert.equal((await upload()).status,401);
      assert.equal((await upload(a)).status,403);
      const created=await upload(root); assert.equal(created.status,201,await created.clone().text());
      const {id}=await created.json();
      assert.equal((await fetch(base+'/api/forum/'+id+'/pdf')).status,401);
      const pdf=await request('/api/forum/'+id+'/pdf',{cookie:a});assert.equal(pdf.status,200);assert.equal(pdf.headers.get('content-type'),'application/pdf');
      assert.equal((await request('/api/forum/'+id+'/comments',{method:'POST',cookie:a,body:{content:'Question',reference:'Page 1'}})).status,201);
      let topic=(await (await request('/api/forum/'+id,{cookie:a})).json()).topic;
      const commentId=topic.comments[0].id;
      assert.equal((await request('/api/forum/comments/'+commentId,{method:'PUT',cookie:b,body:{content:'Impersonation'}})).status,403);
      assert.equal((await request('/api/forum/comments/'+commentId,{method:'PUT',cookie:a,body:{content:'Edited'}})).status,200);
      assert.equal((await request('/api/forum/'+id+'/comments',{method:'POST',cookie:b,body:{content:'Reply',parentId:commentId}})).status,201);
      assert.equal((await request('/api/forum/comments/'+commentId,{method:'DELETE',cookie:a})).status,403);
      assert.equal((await request('/api/forum/comments/'+commentId,{method:'DELETE',cookie:root})).status,200);
      topic=(await (await request('/api/forum/'+id,{cookie:a})).json()).topic;
      assert.equal(topic.comments[0].content,'');assert.equal(topic.comments[0].reference,null);assert.equal(topic.comments.length,2);
      assert.equal((await request('/api/forum/'+id+'/comments',{method:'POST',cookie:a,body:{content:'Blocked reply',parentId:commentId}})).status,400);
      assert.equal((await request('/api/forum/'+id+'/comments',{method:'POST',cookie:a,body:{content:'   '}})).status,400);
    });

    await t.test('locations are preset without assigning items and only admins may add or assign them', async () => {
      const data = await (await request('/api/inventory', { cookie: root })).json();
      assert.deepEqual(data.locations.map(location => location.name).sort(), ['Holzwerkstatt', 'Elektronikbereich', 'Kreativraum', 'Keller'].sort());
      assert.ok(data.items.every(item => item.locationId === null));
      const locationId = data.locations[0].id;
      assert.equal((await request('/api/inventory/locations', { method: 'POST', cookie: a, body: { name: 'Lager' } })).status, 403);
      assert.equal((await request('/api/inventory/locations', { method: 'POST', cookie: root, body: { name: 'Lager' } })).status, 201);
      assert.equal((await request('/api/inventory/locations', { method: 'POST', cookie: root, body: { name: ' lager ' } })).status, 409);
      await prisma.equipmentSuggestion.update({ where: { id: suggestion.id }, data: { status: 'PURCHASED' } });
      const before = await prisma.equipmentSuggestion.findUnique({ where: { id: suggestion.id } });
      for (const cookie of [a, b]) assert.equal((await request('/api/inventory', { method: 'PUT', cookie, body: { id: suggestion.id, locationId } })).status, 403);
      assert.equal((await request('/api/inventory', { method: 'PUT', cookie: root, body: { id: suggestion.id, locationId: 999999 } })).status, 404);
      assert.equal((await request('/api/inventory', { method: 'PUT', cookie: root, body: { id: suggestion.id, locationId } })).status, 200);
      const assigned = await (await request('/api/inventory', { cookie: a })).json();
      assert.equal(assigned.items.find(item => item.id === suggestion.id).locationId, locationId);
      assert.deepEqual(await prisma.equipmentSuggestion.findUnique({ where: { id: suggestion.id } }), before);
      assert.equal((await request('/api/inventory', { method: 'PUT', cookie: root, body: { id: suggestion.id, locationId: null } })).status, 200);
    });

    await t.test('inventory numbers reject duplicates and categories can be created and assigned by admins', async () => {
      assert.equal((await request('/api/inventory', { method: 'POST', cookie: a, body: { name: 'Forbidden' } })).status, 403);
      assert.equal((await request('/api/inventory', { method: 'POST', cookie: root, body: { name: 'Holzwerkstatt' } })).status, 201);
      assert.equal((await request('/api/inventory', { method: 'POST', cookie: root, body: { name: 'Holzwerkstatt' } })).status, 409);
      await prisma.equipmentSuggestion.update({ where: { id: suggestion.id }, data: { status: 'PURCHASED' } });
      const another = await prisma.equipmentSuggestion.create({ data: { categoryId: category.id, title: 'Second', creatorId: bob.id, creatorName: bob.name, status: 'PURCHASED' } });
      const data = await (await request('/api/inventory', { cookie: root })).json();
      const number = data.items.find(item => item.id === another.id).inventoryNumber;
      const categoryId = data.categories[0].id;
      // Even the item's creator cannot move it or clear its category.
      for (const cookie of [a, b]) {
        for (const target of [categoryId, null]) {
          assert.equal((await request('/api/inventory', { method: 'PUT', cookie, body: { id: suggestion.id, categoryId: target } })).status, 403);
        }
      }
      const unchanged = await (await request('/api/inventory', { cookie: root })).json();
      assert.equal(unchanged.items.find(item => item.id === suggestion.id).categoryId, null);
      assert.equal((await request('/api/inventory', { method: 'PUT', cookie: a, body: { id: suggestion.id, inventoryNumber: 42 } })).status, 403);
      assert.equal((await request('/api/inventory', { method: 'PUT', cookie: root, body: { id: suggestion.id, inventoryNumber: number } })).status, 409);
      assert.equal((await request('/api/inventory', { method: 'PUT', cookie: root, body: { id: suggestion.id, inventoryNumber: -1 } })).status, 400);
      assert.equal((await request('/api/inventory', { method: 'PUT', cookie: root, body: { id: suggestion.id, inventoryNumber: 42, categoryId } })).status, 200);
      const updated = await (await request('/api/inventory', { cookie: root })).json();
      assert.equal(updated.items.find(item => item.id === suggestion.id).inventoryNumber, 42);
      assert.equal(updated.items.find(item => item.id === suggestion.id).categoryId, categoryId);
      assert.equal((await request('/api/inventory', { method: 'PUT', cookie: root, body: { id: suggestion.id, categoryId: null } })).status, 200);
    });

    await t.test('inventory category management blocks unauthorized access and preserves inventory on deletion', async () => {
      const url = '/api/inventory/categories';
      const initial = await (await request('/api/inventory', { cookie: root })).json();
      const id = initial.categories[0].id;
      for (const method of ['PUT', 'DELETE']) {
        assert.equal((await request(url, { method, cookie: a, body: { id, name: 'Unauthorized' } })).status, 403);
        assert.equal((await request(url, { method, cookie: root, origin: 'https://attacker.example', body: { id, name: 'CSRF' } })).status, 403);
        assert.equal((await request(url, { method, cookie: root, body: { id: '1 OR 1=1', name: 'Invalid' } })).status, 400);
        assert.equal((await request(url, { method, cookie: root, body: { id: 999999, name: 'Missing' } })).status, 404);
      }
      assert.equal((await request('/api/inventory', { method: 'POST', cookie: root, body: { name: 'Elektronik' } })).status, 201);
      assert.equal((await request(url, { method: 'PUT', cookie: root, body: { id, name: 'elektronik' } })).status, 409);
      assert.equal((await request(url, { method: 'PUT', cookie: root, body: { id, name: '   ' } })).status, 400);
      const name = "Holz & Metall'; DROP TABLE InventoryNumber; --";
      assert.equal((await request(url, { method: 'PUT', cookie: root, body: { id, name } })).status, 200);
      assert.equal((await request('/api/inventory', { method: 'PUT', cookie: root, body: { id: suggestion.id, categoryId: id } })).status, 200);
      const renamed = await (await request('/api/inventory', { cookie: root })).json();
      assert.equal(renamed.categories.find(category => category.id === id).name, name);
      const before = await prisma.equipmentSuggestion.findUnique({ where: { id: suggestion.id }, include: { materials: true } });
      assert.equal((await request(url, { method: 'DELETE', cookie: root, body: { id } })).status, 200);
      const after = await (await request('/api/inventory', { cookie: root })).json();
      assert.equal(after.categories.some(category => category.id === id), false);
      assert.equal(after.items.find(item => item.id === suggestion.id).categoryId, null);
      assert.equal(after.items.find(item => item.id === suggestion.id).inventoryNumber, 42);
      assert.deepEqual(await prisma.equipmentSuggestion.findUnique({ where: { id: suggestion.id }, include: { materials: true } }), before);
    });

    await t.test('purchase backfill is admin-only, atomic, counted in spending and safe to retry', async () => {
      const inventory = await (await request('/api/inventory', { cookie: root })).json();
      const before = await (await request('/api/equipment', { cookie: root })).json();
      const body = { requestId: randomUUID(), title: 'Nachgetragener Computer', quantity: 2, price: 123.45, categoryId: inventory.categories[0].id, locationId: inventory.locations[0].id };
      const send = (cookie, payload, origin = base) => request('/api/inventory/purchases', { method: 'POST', cookie, body: payload, origin });
      assert.equal((await send(a, body)).status, 403);
      assert.equal((await send(root, body, 'https://attacker.example')).status, 403);
      assert.equal((await send(root, { ...body, price: -1 })).status, 400);
      assert.equal((await send(root, { ...body, quantity: 1.5 })).status, 400);
      assert.equal((await send(root, { ...body, locationId: 999999 })).status, 404);
      assert.equal((await prisma.equipmentSuggestion.findUnique({ where: { id: body.requestId } })), null);
      const response = await send(root, body);
      assert.equal(response.status, 201, await response.clone().text());
      assert.equal((await send(root, body)).status, 201);
      const updated = await (await request('/api/inventory', { cookie: root })).json();
      const item = updated.items.find(item => item.id === body.requestId);
      assert.ok(item.inventoryNumber > 0);
      assert.equal(item.categoryId, body.categoryId);
      assert.equal(item.locationId, body.locationId);
      assert.equal(updated.items.filter(item => item.id === body.requestId).length, 1);
      const after = await (await request('/api/equipment', { cookie: root })).json();
      const difference = equipmentBudgetTotals(after.categories).spentAmount - equipmentBudgetTotals(before.categories).spentAmount;
      assert.ok(Math.abs(difference - 246.9) < 0.000001);
      assert.ok(purchasedGroups(after.categories).some(group => group.items.some(item => item.id === body.requestId)));
    });

    await t.test('every existing API handler rejects anonymous access', async () => {
      assert(routes.length > 60);
      for (const { method, route } of routes) {
        const url = route.replaceAll('[id]', entry.id).replaceAll('[proposalId]', 'missing');
        const response = await request(url, { method });
        assert.equal(response.status, 401, `${method} ${route}: ${await response.text()}`);
      }
    });
    await t.test('public booking-status endpoint stays anonymized without a session', async () => {
      const categoryName = '3D-Drucker';
      const inventoryCategory = await prisma.inventoryCategory.upsert({ where: { name: categoryName }, update: {}, create: { name: categoryName } });
      const machine = await prisma.equipmentSuggestion.create({ data: { categoryId: category.id, title: 'Öffentlicher Testdrucker', creatorId: bob.id, creatorName: bob.name, status: 'PURCHASED' } });
      await prisma.inventoryAssignment.create({ data: { suggestionId: machine.id, categoryId: inventoryCategory.id } });
      const note = 'Geheimnis: Alice hat den Drucker blockiert';
      const booking = await prisma.booking.create({ data: { suggestionId: machine.id, userId: alice.id, startTime: new Date(Date.now() - 3600000), endTime: new Date(Date.now() + 3600000), note, status: 'ACTIVE' } });

      const response = await request('/api/booking-status');
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('access-control-allow-origin'), '*');
      assert.equal(response.headers.get('cache-control'), 'no-store');
      const preflight = await request('/api/booking-status', { method: 'OPTIONS' });
      assert.equal(preflight.status, 204);
      assert.equal(preflight.headers.get('access-control-allow-methods'), 'GET, OPTIONS');

      const payload = await response.json();
      const shown = payload.machines.find(item => item.id === machine.id);
      assert.ok(shown, 'bookable machine missing in public status');
      assert.equal(shown.category, categoryName);
      assert.equal(shown.status, 'BELEGT');
      assert.ok(shown.busyUntil);
      assert.equal(shown.next, null);

      const encoded = JSON.stringify(payload);
      for (const leak of [alice.name, bob.name, alice.id, bob.id, booking.id, note, named.name]) assert(!encoded.includes(leak), `public status leaks personal data: ${leak}`);
      assert(!/"userId"\s*:/.test(encoded), 'public status leaks a userId field');
    });
    await t.test('fake sessions, empty passwords and name-based privilege escalation are rejected', async () => {
      assert.equal((await request('/api/users', { cookie: 'stundentool_session=' + 'a'.repeat(64) })).status, 401);
      assert.equal((await request('/api/auth', { method: 'POST', body: { name: blank.name, password: 'claim-account' } })).status, 401);
      assert.equal((await prisma.user.findUnique({ where: { id: blank.id } })).password, '');
      const cookie = await login(named, 'named-test-only');
      assert.equal((await request('/api/users', { cookie })).status, 403);
    });
    await t.test('members cannot administer users, finances, content or the seed endpoint', async () => {
      for (const [url, method, body] of [
        ['/api/users', 'GET'], ['/api/users', 'POST', { name: 'Attack', role: 'ADMIN' }],
        ['/api/logs', 'GET'], ['/api/funding', 'PUT', { baseHours: 0 }],
        ['/api/news', 'POST', { authorId: alice.id, title: 'Attack', content: 'No' }],
        ['/api/polls', 'POST', { question: 'Attack', options: ['A', 'B'] }],
        ['/api/equipment/budget', 'PUT', { totalAmount: 0 }],
        ['/api/equipment/reorder', 'POST', { updates: [] }],
        ['/api/equipment/auto-number', 'POST'], ['/api/equipment/seed?force=true', 'GET'],
      ]) assert.equal((await request(url, { method, cookie: a, body })).status, 403, url);
      assert.equal((await request('/api/equipment/seed?force=true', { cookie: root })).status, 403);
      assert.equal((await request('/api/users', { cookie: root })).status, 200);
    });
    await t.test('time entry and profile ownership is enforced', async () => {
      for (const method of ['GET', 'PUT', 'DELETE']) {
        assert.equal((await request(`/api/users/${bob.id}`, { method, cookie: a, body: method === 'PUT' ? { password: 'hijack' } : undefined })).status, 403);
        assert.equal((await request(`/api/entries/${entry.id}`, { method, cookie: a, body: method === 'PUT' ? { note: 'hijack' } : undefined })).status, 403);
      }
      assert.equal((await request(`/api/entries?userId=${bob.id}`, { cookie: a })).status, 403);
      assert.equal((await request('/api/entries?all=true', { cookie: a })).status, 403);
      assert.equal((await request(`/api/entries?userId=${alice.id}`, { cookie: a })).status, 200);
      assert.equal((await request(`/api/entries/${aliceEntry.id}`, { cookie: a, method: 'PUT', body: { note: 'Own edit' } })).status, 200);
      assert.equal((await request(`/api/entries/${aliceEntry.id}`, { cookie: a, method: 'PUT', body: { isArchived: true } })).status, 403);
      assert.equal((await request(`/api/entries/${aliceEntry.id}`, { cookie: root, method: 'PUT', body: { isArchived: true } })).status, 200);
      assert.equal((await request(`/api/entries/${aliceEntry.id}`, { cookie: a, method: 'DELETE' })).status, 403);
      for (const url of ['/api/entries/start', '/api/entries/stop', '/api/entries']) {
        assert.equal((await request(url, { cookie: a, method: 'POST', body: { userId: bob.id } })).status, 403);
      }
      assert.equal((await request('/api/entries', { cookie: root, method: 'POST', body: { userId: bob.id, startTime: '2026-01-01T10:00:00Z', endTime: '2026-01-01T11:00:00Z' } })).status, 200);
    });
    await t.test('task/equipment ownership and nested resource IDs are checked', async () => {
      assert.equal((await request(`/api/tasks/${task.id}`, { cookie: a, method: 'PUT', body: { title: 'hijack' } })).status, 403);
      assert.equal((await request(`/api/tasks/${task.id}`, { cookie: b, method: 'PUT', body: { title: 'Owner edit' } })).status, 200);
      assert.equal((await request(`/api/tasks/${aliceTask.id}/step`, { cookie: a, method: 'PUT', body: { stepId: task.steps[0].id, isCompleted: true } })).status, 403);
      assert.equal((await request(`/api/tasks/${aliceTask.id}/material`, { cookie: a, method: 'PUT', body: { materialId: task.materials[0].id, isAcquired: true } })).status, 403);
      assert.equal((await request(`/api/tasks/${task.id}/step`, { cookie: a, method: 'PUT', body: { stepId: task.steps[0].id, isCompleted: true, userRole: 'ADMIN' } })).status, 403);
      assert.equal((await request(`/api/tasks/${task.id}/step`, { cookie: a, method: 'PUT', body: { stepId: task.steps[0].id, isCompleted: true } })).status, 200);
      for (const url of [`/api/equipment/${category.id}`, `/api/equipment/suggestions/${suggestion.id}`, `/api/equipment/materials/${suggestion.materials[0].id}`]) {
        assert.equal((await request(url, { cookie: a, method: 'PUT', body: { title: 'hijack', name: 'hijack' } })).status, 403);
      }
      assert.equal((await request(`/api/equipment/suggestions/${suggestion.id}`, { cookie: b, method: 'PUT', body: { title: 'Owner edit' } })).status, 200);
      assert.equal((await request(`/api/equipment/suggestions/${suggestion.id}`, { cookie: b, method: 'PUT', body: { status: 'PURCHASED' } })).status, 403);
    });
    await t.test('identity forgery and CSRF/content-type bypasses are blocked', async () => {
      for (const [url, body] of [
        ['/api/tasks', { creatorId: bob.id }],
        [`/api/tasks/${task.id}/volunteer`, { userId: bob.id, userName: bob.name }],
        [`/api/tasks/${task.id}/notes`, { userId: alice.id, userName: bob.name, content: 'fake' }],
        [`/api/polls/missing/vote`, { userId: bob.id }],
        [`/api/equipment/suggestions/${suggestion.id}/votes`, { userId: bob.id }],
      ]) assert.equal((await request(url, { cookie: a, method: 'POST', body })).status, 403, url);
      assert.equal((await request(`/api/users/${alice.id}`, { cookie: a, method: 'PUT', body: { email: 'test@example.invalid' }, origin: 'https://evil.invalid' })).status, 403);
      assert.equal((await request(`/api/tasks/${task.id}/notes`, { cookie: a, method: 'POST', body: { userId: bob.id }, contentType: 'text/plain' })).status, 415);
      assert.equal((await fetch(base + '/api/auth', { method: 'DELETE', headers: { Cookie: a } })).status, 403);
    });
    await t.test('credentials never appear in direct or nested API responses', async () => {
      for (const url of ['/api/users', `/api/users/${bob.id}`, '/api/entries?all=true', `/api/entries/${entry.id}`, '/api/tasks', `/api/tasks/${task.id}`, '/api/headlines']) {
        const response = await request(url, { cookie: root });
        assert.equal(response.status, 200, url);
        assert(!/"password(?:Hash)?"\s*:/.test(await response.text()), url);
      }
    });
    await t.test('removed mail subscriptions expose no subscriber profiles and preserve stored settings', async () => {
      await prisma.user.update({ where: { id: bob.id }, data: { email: 'private@example.invalid', emailPref: 'SPECIFIC' } });
      await prisma.task.update({ where: { id: task.id }, data: { subscribers: { connect: { id: bob.id } } } });
      const response = await request('/api/tasks/' + task.id, { cookie: a });
      assert.equal(response.status, 200);
      const payload = await response.json();
      assert(!Object.hasOwn(payload.task, 'subscribers'));
      assert(!JSON.stringify(payload).includes('private@example.invalid'));
      assert.equal((await request('/api/tasks/' + task.id + '/subscribe', { cookie: b, method: 'POST', body: { userId: bob.id, subscribe: false } })).status, 404);
      assert.equal((await request('/api/users/' + bob.id, { cookie: b, method: 'PUT', body: { emailPref: 'ALL' } })).status, 400);
      const stored = await prisma.user.findUnique({ where: { id: bob.id }, include: { subscribedTasks: true } });
      assert.equal(stored.email, 'private@example.invalid');
      assert.equal(stored.emailPref, 'SPECIFIC');
      assert(stored.subscribedTasks.some(item => item.id === task.id));
    });
    await t.test('only admins can promote users and existing sessions receive the new permissions', async () => {
      const url = '/api/users/' + alice.id;
      assert.equal((await request(url, { cookie: a, method: 'PUT', body: { role: 'ADMIN' } })).status, 403);
      assert.equal((await request(url, { cookie: b, method: 'PUT', body: { role: 'ADMIN' } })).status, 403);
      for (const role of ['OWNER', '', null, {}]) {
        assert.equal((await request(url, { cookie: root, method: 'PUT', body: { role } })).status, 400);
      }
      assert.equal((await prisma.user.findUnique({ where: { id: alice.id } })).role, 'USER');
      const response = await request(url, { cookie: root, method: 'PUT', body: { role: 'ADMIN' } });
      assert.equal(response.status, 200);
      const { user } = await response.json();
      assert.equal(user.role, 'ADMIN');
      assert(!('password' in user));
      assert(!('passwordHash' in user));
      assert.equal((await request('/api/users', { cookie: a })).status, 200);
      assert.equal((await request('/api/users/missing-user', { cookie: root, method: 'PUT', body: { role: 'ADMIN' } })).status, 404);
      assert.equal((await request(url, { cookie: root, method: 'PUT', body: { role: 'USER' } })).status, 200);
      assert.equal((await request('/api/users', { cookie: a })).status, 403);
      assert.equal((await request('/api/users/' + admin.id, { cookie: root, method: 'PUT', body: { role: 'USER' } })).status, 409);
      assert.equal((await prisma.user.findUnique({ where: { id: admin.id } })).role, 'ADMIN');
      // Self-demotion works when another admin remains; the session loses admin access immediately.
      assert.equal((await request(url, { cookie: root, method: 'PUT', body: { role: 'ADMIN' } })).status, 200);
      assert.equal((await request(url, { cookie: a, method: 'PUT', body: { role: 'USER' } })).status, 200);
      assert.equal((await request('/api/users', { cookie: a })).status, 403);
    });
    await t.test('new users store hashes and administrators can reset passwords', async () => {
      const created = await request('/api/users', { method: 'POST', cookie: root, body: { name: 'New member', password: 'new-member-test-only' } });
      assert.equal(created.status, 200);
      const { user } = await created.json();
      assert(!('passwordHash' in user));
      const stored = await prisma.user.findUnique({ where: { id: user.id } });
      assert.equal(stored.password, '');
      assert(await verifyPassword('new-member-test-only', stored.passwordHash));
      const memberCookie = await login(user, 'new-member-test-only');
      const reset = await request('/api/users/' + user.id, { method: 'PUT', cookie: root, body: { password: 'reset-test-only' } });
      assert.equal(reset.status, 200);
      assert.equal((await request('/api/tasks', { cookie: memberCookie })).status, 401);
      await login(user, 'reset-test-only');
    });
    await t.test('polls keep confidential voters private and show named voters, with changeable selections', async () => {
      for (const isAnonymous of [true, false]) {
        const poll = await prisma.poll.create({ data: { question: 'Privacy test', isAnonymous, options: { create: [{ text: 'A' }, { text: 'B' }] } }, include: { options: true } });
        const [first, second] = poll.options;
        await prisma.pollVote.create({ data: { pollId: poll.id, optionId: first.id, userId: bob.id, userName: bob.name } });
        async function read(cookie) {
          const response = await request('/api/polls', { cookie });
          assert.equal(response.status, 200);
          const payload = await response.json();
          const result = payload.polls.find(item => item.id === poll.id);
          const encoded = JSON.stringify(result);
          assert(!/"(?:userId|userName|votes|createdAtVote)"\s*:/.test(encoded));
          assert(!encoded.includes(bob.id));
          if (isAnonymous) {
            assert(!encoded.includes(bob.name));
            assert(result.options.every(option => !Object.hasOwn(option, 'voterNames')));
          } else {
            assert.deepEqual(result.options.find(option => option.id === first.id).voterNames, [bob.name]);
          }
          return result;
        }
        assert.equal((await read(root)).myOptionId, null);
        assert.equal((await read(a)).totalVotes, 1);
        assert.equal((await read(b)).myOptionId, first.id);
        let response = await request('/api/polls/' + poll.id + '/vote', { cookie: a, method: 'POST', body: { optionId: first.id } });
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { myOptionId: first.id });
        response = await request('/api/polls/' + poll.id + '/vote', { cookie: a, method: 'POST', body: { optionId: second.id } });
        assert.equal(response.status, 200);
        const updated = await read(a);
        assert.equal(updated.myOptionId, second.id);
        assert.equal(updated.totalVotes, 2);
        assert.deepEqual(updated.options.map(o => o.voteCount).sort(), [1, 1]);
        if (!isAnonymous) {
          for (const cookie of [root, a, b]) {
            const named = await read(cookie);
            assert.deepEqual(named.options.find(option => option.id === second.id).voterNames, [alice.name]);
          }
        }
        assert.equal((await read(root)).myOptionId, null);
        assert.equal(await prisma.pollVote.count({ where: { pollId: poll.id, userId: alice.id } }), 1);
        assert.equal((await request('/api/polls/' + poll.id, { cookie: root, method: 'PUT', body: { votes: { deleteMany: {} } } })).status, 400);
        assert.equal((await request('/api/polls/' + poll.id, { cookie: root, method: 'PUT', body: { isAnonymous: !isAnonymous } })).status, 400);
        assert.equal((await request('/api/polls/' + poll.id + '/vote', { cookie: a, method: 'POST', body: { optionId: 'wrong-poll-option' } })).status, 400);
        assert.equal((await request('/api/polls/' + poll.id, { cookie: root, method: 'PUT', body: { isActive: false } })).status, 200);
        assert.equal((await request('/api/polls/' + poll.id + '/vote', { cookie: a, method: 'POST', body: { optionId: first.id } })).status, 409);
        const closed = await read(root);
        assert.equal(closed.totalVotes, 2);
      }
    });
    await t.test('time entries reject invalid dates and durations without changing data', async () => {
      const user = await prisma.user.create({ data: { name: 'Time validation test' } });
      const startTime = '2026-01-01T10:00:00.000Z';
      const endTime = '2026-01-01T11:00:00.000Z';
      const saved = await prisma.timeEntry.create({ data: { userId: user.id, startTime, endTime } });
      const url = '/api/entries/' + saved.id;
      for (const invalid of ['not-a-date', '', null, 123, true, {}, [], '2026-02-30T10:00:00Z', '2026-01-01T24:00:00Z']) {
        for (const field of ['startTime', 'endTime']) {
          assert.equal((await request('/api/entries', { cookie: root, method: 'POST', body: { userId: user.id, startTime, endTime, [field]: invalid } })).status, 400);
          assert.equal((await request(url, { cookie: root, method: 'PUT', body: { [field]: invalid } })).status, 400);
        }
      }
      for (const end of [startTime, '2026-01-01T09:00:00Z', '2026-01-01T20:00:00.001Z']) {
        assert.equal((await request('/api/entries', { cookie: root, method: 'POST', body: { userId: user.id, startTime, endTime: end } })).status, 400);
        assert.equal((await request(url, { cookie: root, method: 'PUT', body: { endTime: end } })).status, 400);
      }
      // Validate a partial edit against the unchanged other endpoint too.
      assert.equal((await request(url, { cookie: root, method: 'PUT', body: { startTime: endTime } })).status, 400);
      assert.deepEqual(await prisma.timeEntry.findUnique({ where: { id: saved.id } }), saved);
      assert.equal(await prisma.timeEntry.count({ where: { userId: user.id } }), 1);
      for (const [start, end] of [
        [startTime, '2026-01-01T20:00:00Z'],
        ['2026-01-01T23:00:00Z', '2026-01-02T01:00:00Z'],
        ['2026-03-29T01:30:00+01:00', '2026-03-29T03:30:00+02:00'],
      ]) {
        assert.equal((await request('/api/entries', { cookie: root, method: 'POST', body: { userId: user.id, startTime: start, endTime: end } })).status, 200);
        assert.equal((await request(url, { cookie: root, method: 'PUT', body: { startTime: start, endTime: end } })).status, 200);
      }
      // Old running timers can still be edited and stopped with the existing six-hour cap.
      const timer = await prisma.timeEntry.create({ data: { userId: user.id, startTime: new Date(Date.now() - 12 * 3600000) } });
      const timerUrl = '/api/entries/' + timer.id;
      assert.equal((await request(timerUrl, { cookie: root, method: 'PUT', body: { note: 'Still running' } })).status, 200);
      assert.equal((await request(timerUrl, { cookie: root, method: 'PUT', body: { isConfirmed: true } })).status, 400);
      assert.equal((await request(timerUrl, { cookie: root, method: 'PUT', body: { startTime: new Date(Date.now() + 3600000).toISOString() } })).status, 400);
      const stopped = await request('/api/entries/stop', { cookie: root, method: 'POST', body: { userId: user.id } });
      assert.equal(stopped.status, 200);
      const stoppedEntry = (await stopped.json()).entry;
      assert.equal(new Date(stoppedEntry.endTime) - new Date(stoppedEntry.startTime), 6 * 3600000);
      const future = await prisma.timeEntry.create({ data: { userId: user.id, startTime: new Date(Date.now() + 3600000) } });
      assert.equal((await request('/api/entries/stop', { cookie: root, method: 'POST', body: { userId: user.id } })).status, 400);
      assert.deepEqual(await prisma.timeEntry.findUnique({ where: { id: future.id } }), future);
    });
    await t.test('failed user deletion preserves entries and related records; successful deletion is atomic', async () => {
      for (const kind of ['task', 'newsPost', 'headline', 'equipmentSuggestion']) {
        const user = await prisma.user.create({ data: { name: 'Deletion test ' + kind } });
        const entry = await prisma.timeEntry.create({ data: { userId: user.id, startTime: new Date(), note: 'Keep this entry' } });
        const data = {
          task: { title: 'Keep task', creatorId: user.id, creatorName: user.name },
          newsPost: { title: 'Keep post', content: 'Keep content', authorId: user.id },
          headline: { content: 'Keep headline', authorId: user.id },
          equipmentSuggestion: { title: 'Keep suggestion', categoryId: category.id, creatorId: user.id, creatorName: user.name },
        }[kind];
        const related = await prisma[kind].create({ data });
        const response = await request('/api/users/' + user.id, { cookie: root, method: 'DELETE' });
        assert.equal(response.status, 409);
        assert.match((await response.json()).error, /keine Daten gelöscht/);
        assert.deepEqual(await prisma.timeEntry.findUnique({ where: { id: entry.id } }), entry);
        assert.deepEqual(await prisma.user.findUnique({ where: { id: user.id } }), user);
        assert.deepEqual(await prisma[kind].findUnique({ where: { id: related.id } }), related);
      }
      const user = await prisma.user.create({ data: { name: 'Deletable test user' } });
      await prisma.timeEntry.create({ data: { userId: user.id, startTime: new Date() } });
      await prisma.session.create({ data: { userId: user.id, tokenHash: 'deletion-test-session', expiresAt: new Date(Date.now() + 60000) } });
      assert.equal((await request('/api/users/' + user.id, { cookie: root, method: 'DELETE' })).status, 200);
      assert.equal(await prisma.user.findUnique({ where: { id: user.id } }), null);
      assert.equal(await prisma.timeEntry.count({ where: { userId: user.id } }), 0);
      assert.equal(await prisma.session.count({ where: { userId: user.id } }), 0);
      assert.equal((await request('/api/users/' + user.id, { cookie: root, method: 'DELETE' })).status, 404);
    });
    await t.test('roles are read fresh; logout, expiry and password changes revoke access', async () => {
      await prisma.user.update({ where: { id: admin.id }, data: { role: 'USER' } });
      assert.equal((await request('/api/users', { cookie: root })).status, 403);
      await prisma.user.update({ where: { id: admin.id }, data: { role: 'ADMIN' } });
      assert.equal((await request('/api/auth', { method: 'DELETE', cookie: a })).status, 200);
      assert.equal((await request('/api/tasks', { cookie: a })).status, 401);
      a = await login(alice, 'alice-test-only');
      await prisma.session.updateMany({ where: { userId: alice.id }, data: { expiresAt: new Date(0) } });
      assert.equal((await request('/api/tasks', { cookie: a })).status, 401);
      a = await login(alice, 'alice-test-only');
      assert.equal((await request(`/api/users/${alice.id}`, { method: 'PUT', cookie: a, body: { password: 'new-alice-test-only' } })).status, 200);
      assert.equal((await request('/api/tasks', { cookie: a })).status, 401);
      const changed = await prisma.user.findUnique({ where: { id: alice.id } });
      assert.equal(changed.password, '');
      assert(await verifyPassword('new-alice-test-only', changed.passwordHash));
      a = await login(alice, 'new-alice-test-only');
      assert.equal((await request('/api/tasks', { cookie: a })).status, 200);
    });
    await t.test('3D drafts are private per account and reject stale edits', async () => {
      const url = '/api/space/draft';
      const load = async cookie => {
        const response = await request(url, { cookie });
        assert.equal(response.status, 200);
        assert.match(response.headers.get('cache-control'), /private, no-store/);
        return response.json();
      };
      const plan = { walls: [], windows: [], floors: [], ceilings: [],
        objects: [{ id: 'box', type: 'kiste', x: 42, y: 0, z: 0 }],
        placements: [{ id: 'tool', in: 'box', note: 'Alice only' }] };
      const save = (cookie, userId, version, changes = plan, extra = {}) => request(url, {
        method: 'PUT', cookie, body: { userId, version, plan: changes }, ...extra,
      });
      assert.equal((await request(url)).status, 401);
      assert.equal((await save(undefined, alice.id, null)).status, 401);
      assert.equal((await load(a)).plan, null);
      assert.equal((await save(a, alice.id, null, plan, { origin: 'https://other.invalid' })).status, 403);
      assert.equal((await save(a, alice.id, null, { ...plan, items: [] })).status, 400);
      assert.equal((await save(a, alice.id, null, { ...plan, placements: [{ id: 'x', in: 'missing' }] })).status, 400);
      const first = await save(a, alice.id, null);
      assert.equal(first.status, 200);
      const { version } = await first.json();
      assert.equal((await save(a, alice.id, null)).status, 409);
      assert.equal((await load(b)).plan, null);
      assert.equal((await load(root)).plan, null);
      assert.equal((await save(b, alice.id, version)).status, 403);
      assert.equal((await save(root, alice.id, version)).status, 403);
      assert.equal((await save(b, bob.id, null, { ...plan, placements: [] })).status, 200);
      assert.deepEqual((await load(a)).plan, plan);
      assert.equal((await save(a, alice.id, version, { ...plan, objects: [], placements: [] })).status, 200);
      assert.equal((await save(a, alice.id, version)).status, 409);
      assert.deepEqual((await load(a)).plan.objects, []);
      assert.deepEqual((await load(b)).plan.objects, plan.objects);
    });

    await t.test('3D sharing publishes one read-only snapshot, omits private notes and supports withdrawal', async () => {
      const url = '/api/space/shared';
      const share = (cookie, userId, version, previous = null) =>
        request(url, { cookie, method: 'PUT', body: { userId, version, previous } });
      const withdraw = (cookie, userId, id) =>
        request(url, { cookie, method: 'DELETE', body: { userId, id } });
      const list = async cookie => (await request(url, { cookie })).json();
      const get = (cookie, id) => request(url + '?id=' + id, { cookie });
      const plan = { walls: [], windows: [], floors: [], ceilings: [],
        objects: [{ id: 'cabinet', type: 'schrank', x: 45, y: 0, z: 0 }],
        placements: [{ id: 'tool', in: 'cabinet', note: 'Private note' }] };
      const save = async version => (await request('/api/space/draft', {
        cookie: root, method: 'PUT', body: { userId: admin.id, version, plan },
      })).json();
      const first = await save(null);
      assert.deepEqual(await list(b), []);
      assert.equal((await share(b, admin.id, first.version)).status, 403);
      const published = await share(root, admin.id, first.version);
      assert.equal(published.status, 200);
      const { id } = await published.json();
      assert.deepEqual(await list(root), []);
      assert.deepEqual(await list(b), [{ id, title: 'Tests Entwurf' }]);
      assert.equal((await get(undefined, id)).status, 401);
      const response = await get(b, id);
      assert.match(response.headers.get('cache-control'), /private, no-store/);
      assert.deepEqual(await response.json(), { title: 'Tests Entwurf',
        plan: { ...plan, placements: [{ id: 'tool', in: 'cabinet' }] } });
      assert.equal((await withdraw(b, admin.id, id)).status, 403);
      assert.equal((await withdraw(b, bob.id, id)).status, 409);
      plan.objects[0].x = 90;
      const second = await save(first.version);
      assert.equal((await (await get(b, id)).json()).plan.objects[0].x, 45);
      assert.equal((await share(root, admin.id, first.version, id)).status, 409);
      const next = await (await share(root, admin.id, second.version, id)).json();
      assert.equal((await (await get(b, next.id)).json()).plan.objects[0].x, 90);
      assert.equal((await withdraw(root, admin.id, id)).status, 409);
      assert.equal((await withdraw(root, admin.id, next.id)).status, 200);
      assert.equal((await get(b, next.id)).status, 404);
      assert.deepEqual(await list(b), []);
      const mine = await (await request('/api/space/draft', { cookie: root })).json();
      assert.equal(mine.share, null);
      assert.deepEqual(mine.plan, plan);
    });

    await t.test('Rundgang requires a session and follows the equipment ID across inventory changes', async () => {
      const id = randomUUID();
      const tour = path.join(env.FORUM_UPLOAD_DIR, 'rundgang');
      fs.mkdirSync(path.join(tour, 'js'), { recursive: true });
      fs.mkdirSync(path.join(tour, 'img'), { recursive: true });
      fs.writeFileSync(path.join(tour, 'index.html'), '<main>Rundgang</main>');
      fs.writeFileSync(path.join(tour, 'js', 'app.js'), 'export {};');
      fs.writeFileSync(path.join(tour, 'img', 'logo.webp'), 'test');
      fs.writeFileSync(path.join(tour, 'stil.css'), 'body {}');
      fs.writeFileSync(path.join(tour, 'model.json'), JSON.stringify({
        items: [{ id: 'testgeraet', equipmentId: id }], objects: [{ item: 'testgeraet' }],
      }));
      const redirect = await fetch(base + '/3d?q=2', { redirect: 'manual' });
      assert.equal(redirect.status, 303);
      assert.equal(redirect.headers.get('location'), '/?rundgang=1&q=2');
      for (const url of ['/3d/space.json', '/3d/js/app.js', '/3d/img/logo.webp']) {
        const denied = await request(url);
        assert.equal(denied.status, 401);
        assert.match(denied.headers.get('cache-control'), /no-store/);
      }
      const entry = await fetch(base + '/3d?q=2', { headers: { Cookie: a }, redirect: 'manual' });
      assert.equal(entry.status, 303);
      assert.equal(entry.headers.get('location'), '/dashboard/rundgang?q=2');
      for (const file of files(tour)) {
        if (file.endsWith('model.json')) continue;
        const url = '/3d/' + path.relative(tour, file).replaceAll('\\', '/');
        const result = await request(url, { cookie: a });
        assert.equal(result.status, 200, url);
        assert.match(result.headers.get('cache-control'), /private, no-store/);
        if (url.endsWith('.js')) assert.match(result.headers.get('content-type'), /text\/javascript/);
        if (url.endsWith('.webp')) assert.equal(result.headers.get('content-type'), 'image/webp');
        assert.equal((await result.arrayBuffer()).byteLength, fs.statSync(file).size);
      }
      for (const url of ['/3d/model.json', '/3d/editor', '/3d/server.mjs', '/3d/data/space.json', '/3d/mitglieder/space.json']) {
        assert.equal((await request(url, { cookie: a })).status, 404);
      }
      const category = await prisma.equipmentCategory.create({ data: { title: 'Rundgang' } });
      await prisma.equipmentSuggestion.create({ data: { id, title: 'Testgerät', creatorId: alice.id, creatorName: alice.name,
        categoryId: category.id, status: 'PURCHASED', quantity: 3 } });
      const getScene = async () => {
        const response = await request('/3d/space.json', { cookie: a });
        assert.equal(response.status, 200);
        assert.match(response.headers.get('cache-control'), /private, no-store/);
        return response.json();
      };
      const inventory = await (await request('/api/inventory', { cookie: a })).json();
      assert.equal(inventory.items.find(row => row.id === id).tour, '/dashboard/rundgang#testgeraet');
      const detail = await (await request('/api/equipment/suggestions/' + id, { cookie: a })).json();
      assert.equal(detail.tour, '/dashboard/rundgang#testgeraet');
      const first = (await getScene()).items.find(item => item.equipmentId === id);
      assert.equal(first.id, 'testgeraet');
      assert.equal(first.qty, 3);
      assert(!('note' in first));
      const location = inventory.locations[0];
      const number = +first.inv.slice(4) + 10000;
      assert.equal((await request('/api/inventory', { method: 'PUT', cookie: root, body: {
        id, inventoryNumber: number, locationId: location.id,
      } })).status, 200);
      const changed = (await getScene()).items.find(item => item.id === first.id);
      assert.equal(changed.inv, 'INV-' + number);
      assert.equal(changed.location, location.name);
      await prisma.equipmentSuggestion.update({ where: { id }, data: { status: 'REJECTED' } });
      const after = await getScene();
      assert(!after.items.some(item => item.id === first.id));
      assert(!after.objects.some(object => object.item === first.id));
      await request('/api/auth', { method: 'DELETE', cookie: a });
      assert.equal((await request('/3d/space.json', { cookie: a })).status, 401);
    });
    await t.test('repeated failed logins are throttled', async () => {
      for (let i = 0; i < 20; i++) {
        assert.equal((await request('/api/auth', { method: 'POST', body: { name: 'Missing account', password: 'wrong' } })).status, 401);
      }
      assert.equal((await request('/api/auth', { method: 'POST', body: { name: 'Missing account', password: 'wrong' } })).status, 429);
    });
    console.log(`Checked ${routes.length} protected API handlers against anonymous access.`);
  } catch (error) {
    console.error(log);
    throw error;
  } finally {
    await prisma.$disconnect();
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F']);
    else server.kill('SIGTERM');
    // The isolated temporary database is retained for diagnosing test failures.
  }
});
