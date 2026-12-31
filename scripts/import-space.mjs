import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const source = resolve(process.argv[2] || '3D MakerSpace/web/editor/data/space.json');
const data = JSON.parse(readFileSync(source, 'utf8'));
const links = JSON.parse(readFileSync('3D MakerSpace/links.json', 'utf8'));
const ids = new Set(data.items.map(item => item.id));
const objects = new Set(data.objects.map(object => object.id));
assert.equal(ids.size, data.items.length, 'Doppelte Gerätekennung');
assert.equal(objects.size, data.objects.length, 'Doppelte Objektkennung');
assert.deepEqual(ids, new Set(Object.keys(links)), 'Bitte zuerst die Gerätezuordnung in links.json prüfen');
assert.equal(new Set(Object.values(links)).size, ids.size, 'Doppelte Inventarzuordnung');
for (const item of data.items) {
  assert(/^[a-z0-9-]+$/.test(item.id) && item.name && data.categories.some(c => c.id === item.cat), item.id);
  assert(!item.in || objects.has(item.in), 'Fehlender Lagerort für ' + item.id);
}
for (const object of data.objects) {
  assert(!object.item || ids.has(object.item), 'Fehlender Eintrag für ' + object.id);
  assert([object.x, object.y, object.z].every(Number.isFinite), object.id);
}

// Keep only rendering fields. Inventory numbers and quantities come from SQLite at request time.
const fields = {
  categories: 'id name color',
  rooms: 'id name text x1 y1 x2 y2 z view',
  walls: 'id x1 y1 x2 y2 z0 z1 color solid',
  floors: 'id x1 y1 x2 y2 z mat',
  ceilings: 'id name x1 y1 x2 y2 z',
  windows: 'id x1 y1 x2 y2 z0 z1 n',
  objects: 'id type x y z rot name w d h storage item decor open mirror',
  items: 'id name model cat desc tags confirmed in',
};
const scene = {};
for (const [section, keys] of Object.entries(fields)) {
  const allowed = new Set(keys.split(' '));
  scene[section] = data[section].map(row => Object.fromEntries(
    Object.entries(row).filter(([key]) => allowed.has(key))
  ));
}
scene.items = scene.items.map(item => ({ ...item, equipmentId: links[item.id] }));
const target = resolve(process.env.FORUM_UPLOAD_DIR || 'uploads/forum', 'rundgang');
mkdirSync(target, { recursive: true });
writeFileSync(resolve(target, 'model.json'), JSON.stringify(scene) + '\n');
console.log(ids.size, 'Inventarpositionen und', objects.size, '3D-Objekte übernommen.');
