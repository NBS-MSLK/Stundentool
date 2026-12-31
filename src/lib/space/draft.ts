// A personal layout contains geometry and placements only. Live inventory, rooms
// and categories always come from the authenticated member scene.
type Row = Record<string, unknown>;
const fields = {
  walls: 'x1 y1 x2 y2 z0 z1 color solid',
  floors: 'x1 y1 x2 y2 z mat ceil',
  ceilings: 'x1 y1 x2 y2 z',
  windows: 'x1 y1 x2 y2 z0 z1 n color matt',
  objects: 'type x y z rot w d h storage item decor open mirror',
  placements: 'in note',
};
const isRow = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v);
const id = (v: unknown) => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(v) && !(v in Object.prototype);
const size = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 10000;

function validField(k: string, value: unknown) {
  switch (k) {
    case 'id': case 'type': case 'item': case 'in': case 'mat': return id(value);
    case 'color': return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
    case 'name': case 'note': return typeof value === 'string' && value.length <= 2000;
    case 'solid': case 'matt': case 'storage': case 'open': case 'mirror': case 'decor':
      return typeof value === 'boolean';
    case 'w': case 'd': case 'h': return size(value) && value > 0;
    case 'n': return size(value) && Number.isInteger(value) && value > 0 && value <= 100;
    case 'rot': return typeof value === 'number' && Number.isFinite(value);
    default: return size(value);
  }
}

export function validDraft(plan: unknown) {
  if (!isRow(plan) || Object.keys(plan).length !== Object.keys(fields).length) return false;
  const objects = new Set<string>();
  for (const [section, keys] of Object.entries(fields)) {
    const rows = plan[section];
    if (!Array.isArray(rows) || rows.length > 500) return false;
    const allowed = new Set(['id', ...keys.split(' ')]);
    if (section !== 'placements') allowed.add('name');
    const seen = new Set<string>();
    for (const row of rows) {
      if (!isRow(row) || typeof row.id !== 'string' || seen.has(row.id)) return false;
      seen.add(row.id);
      if (!Object.entries(row).every(([k, v]) => allowed.has(k) && validField(k, v))) return false;
      if (section === 'objects') {
        if (!id(row.type) || ![row.x, row.y, row.z].every(size)) return false;
        objects.add(row.id);
      } else if (section === 'placements') {
        if (typeof row.in === 'string' && !objects.has(row.in)) return false;
      } else {
        const { x1, x2, y1, y2, z0, z1 } = row;
        if (!size(x1) || !size(x2) || !size(y1) || !size(y2) || x2 <= x1 || y2 <= y1) return false;
        if (section === 'floors' || section === 'ceilings') {
          if (!size(row.z)) return false;
        } else if (!size(z0) || !size(z1) || z1 <= z0) return false;
      }
    }
  }
  return true;
}
