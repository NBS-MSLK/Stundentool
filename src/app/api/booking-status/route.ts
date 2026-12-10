import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { BOOKABLE_CATEGORIES } from '@/lib/bookable';

// Öffentliche, anonymisierte Geräte-Verfügbarkeit für die Website
// (ms-web, /werkstatt/buchungen/). Absichtlich OHNE Personenbezo-gene
// Daten: keine Benutzernamen, keine Notizen, keine Buchungs-IDs.
// Nur: Gerät, Kategorie, frei/belegt, bis wann belegt, nächste Buchung.
export const dynamic = 'force-dynamic';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'no-store',
};

function isBookable(categoryName: string | null | undefined) {
  return !!categoryName && (BOOKABLE_CATEGORIES as readonly string[]).includes(categoryName);
}

type MachineRow = {
  id: string;
  title: string;
  inventoryNumber: number | null;
  categoryName: string | null;
};

export async function GET() {
  try {
    const now = new Date();

    // Gleiche Maschinen-Quelle wie /api/bookings (nur öffentliche Felder).
    const machines = await prisma.$queryRaw<Array<MachineRow>>`
      SELECT s.id, s.title, n.number AS inventoryNumber, c.name AS categoryName
      FROM EquipmentSuggestion s
      LEFT JOIN InventoryNumber n ON n.suggestionId = s.id
      LEFT JOIN InventoryAssignment a ON a.suggestionId = s.id
      LEFT JOIN InventoryCategory c ON c.id = a.categoryId
      WHERE s.status = 'PURCHASED'`;
    const bookable = machines.filter((m) => isBookable(m.categoryName));
    const ids = bookable.map((m) => m.id);

    // Zukünftige/laufende Buchungen – bewusst nur Zeitfenster, keine Inhalte.
    const bookings = ids.length
      ? await prisma.booking.findMany({
          where: { suggestionId: { in: ids }, status: 'ACTIVE', endTime: { gt: now } },
          select: { suggestionId: true, startTime: true, endTime: true },
          orderBy: { startTime: 'asc' },
        })
      : [];

    const byMachine = new Map<string, typeof bookings>();
    for (const b of bookings) {
      const list = byMachine.get(b.suggestionId);
      if (list) list.push(b);
      else byMachine.set(b.suggestionId, [b]);
    }

    const categoryRank = (name: string | null) => {
      const i = (BOOKABLE_CATEGORIES as readonly string[]).indexOf(name ?? '');
      return i === -1 ? 999 : i;
    };

    const out = bookable
      .slice()
      .sort((a, b) => categoryRank(a.categoryName) - categoryRank(b.categoryName))
      .map((m) => {
        const list = byMachine.get(m.id) ?? [];
        const busy = list.filter((b) => b.startTime <= now && b.endTime > now);
        const next = list.find((b) => b.startTime > now) ?? null;
        const busyUntil = busy.length
          ? busy.reduce((max, b) => (b.endTime > max ? b.endTime : max), busy[0].endTime)
          : null;
        return {
          id: m.id,
          title: m.title,
          inventoryNumber: m.inventoryNumber,
          category: m.categoryName,
          status: busy.length ? 'BELEGT' : 'FREI',
          busyUntil: busyUntil ? busyUntil.toISOString() : null,
          next: next
            ? { start: next.startTime.toISOString(), end: next.endTime.toISOString() }
            : null,
        };
      });

    return NextResponse.json({ generatedAt: now.toISOString(), machines: out }, { headers: CORS_HEADERS });
  } catch (error) {
    console.error('booking-status fehlgeschlagen');
    return NextResponse.json(
      { error: 'Interner Fehler.' },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}

// Preflight-Robustheit (Browser-CORS), obwohl ein einfacher GET keinen
// Preflight auslöst.
export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      ...CORS_HEADERS,
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}