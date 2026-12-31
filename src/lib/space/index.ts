import prisma from '../prisma';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { uploadRoot } from '../forum';

type Scene = {
  items: { id: string; equipmentId: string }[];
  objects: { item?: string }[];
};

export function tourRoot() {
  return join(/* turbopackIgnore: true */ uploadRoot(), 'rundgang');
}

async function readScene(): Promise<Scene> {
  const file = join(/* turbopackIgnore: true */ tourRoot(), 'model.json');
  return JSON.parse(await readFile(/* turbopackIgnore: true */ file, 'utf8'));
}

// Inventory and equipment details must still work without an installed tour.
export async function tourLinks() {
  const links = new Map<string, string>();
  try {
    const scene = await readScene();
    for (const item of scene.items) {
      if (/^[a-z0-9-]+$/.test(item.id)) links.set(item.equipmentId, '/dashboard/rundgang#' + item.id);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Rundgang konnte nicht geladen werden.');
  }
  return links;
}

type Row = { id: string; number: number; quantity: number; title: string; location: string | null };

export async function memberScene() {
  const scene = await readScene();
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT s.id, s.title, s.quantity, n.number, l.name AS location
    FROM EquipmentSuggestion s JOIN InventoryNumber n ON n.suggestionId = s.id
    LEFT JOIN InventoryPlacement p ON p.suggestionId = s.id
    LEFT JOIN InventoryLocation l ON l.id = p.locationId
    WHERE s.status = 'PURCHASED'`;
  const inventory = new Map(rows.map(row => [row.id, row]));
  const items = scene.items.flatMap(item => {
    const row = inventory.get(item.equipmentId);
    if (!row) return [];
    return [{
      ...item, inv: 'INV-' + String(row.number).padStart(4, '0'), qty: row.quantity,
      inventoryTitle: row.title, location: row.location,
    }];
  });
  const active = new Set(items.map(item => item.id));
  const objects = scene.objects.filter(object => !object.item || active.has(object.item));
  return { ...scene, items, objects };
}
