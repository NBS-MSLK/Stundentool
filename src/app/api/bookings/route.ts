import { NextResponse } from 'next/server';
import { AccessError, secureRoute } from '@/lib/api-access';
import { getSession } from '@/lib/session';
import prisma from '@/lib/prisma';
import { BOOKABLE_CATEGORIES, MAX_ADVANCE_DAYS, MAX_ACTIVE_BOOKINGS_PER_USER } from '@/lib/bookable';

const MAX_ADVANCE_MS = MAX_ADVANCE_DAYS * 24 * 60 * 60 * 1000;

function parseDateTime(value: unknown, label: string): Date {
  if (typeof value !== 'string') throw new AccessError(400, `${label} fehlt oder ist ungültig.`);
  const date = new Date(value);
  if (isNaN(date.getTime())) throw new AccessError(400, `${label} ist ungültig.`);
  return date;
}

function isBookable(categoryName: string | null | undefined) {
  return !!categoryName && (BOOKABLE_CATEGORIES as readonly string[]).includes(categoryName);
}

async function handleGET() {
  const session = await getSession();
  if (!session) throw new AccessError(401, 'Bitte erneut anmelden.');

  const machines = await prisma.$queryRaw<Array<{ id: string; title: string; imageUrl: string | null; inventoryNumber: number | null; categoryName: string | null; locationName: string | null }>>`
    SELECT s.id, s.title, s.imageUrl AS imageUrl, n.number AS inventoryNumber, c.name AS categoryName, l.name AS locationName
    FROM EquipmentSuggestion s
    LEFT JOIN InventoryNumber n ON n.suggestionId = s.id
    LEFT JOIN InventoryAssignment a ON a.suggestionId = s.id
    LEFT JOIN InventoryCategory c ON c.id = a.categoryId
    LEFT JOIN InventoryPlacement p ON p.suggestionId = s.id
    LEFT JOIN InventoryLocation l ON l.id = p.locationId
    WHERE s.status = 'PURCHASED'`;
  const bookable = (machines as any[]).filter(item => isBookable(item.categoryName));
  const bookableIds = bookable.map(item => item.id);

  const myAccess = session.user.role === 'ADMIN' ? [] : await prisma.machineAccess.findMany({
    where: { userId: session.user.id, suggestionId: { in: bookableIds } },
    select: { suggestionId: true },
  });
  const myAccessIds = new Set(myAccess.map(a => a.suggestionId));
  const machinesLocked = new Map(bookable.map(m => [m.id, session.user.role !== 'ADMIN' && !myAccessIds.has(m.id)]));

  const active = bookableIds.length
    ? await prisma.booking.findMany({
        where: { suggestionId: { in: bookableIds }, status: 'ACTIVE', endTime: { gt: new Date() } },
        orderBy: { startTime: 'asc' },
      })
    : [];

  const userIds = [...new Set(active.map(b => b.userId))];
  const machineTitles = new Map(bookable.map(m => [m.id, m.title]));
  const machineNumbers = new Map(bookable.map(m => [m.id, m.inventoryNumber]));
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } });
  const nameById = new Map(users.map(u => [u.id, u.name]));

  const bookings = active.map(b => ({
    id: b.id,
    suggestionId: b.suggestionId,
    userId: b.userId,
    userName: nameById.get(b.userId) || 'Unbekannt',
    machineTitle: machineTitles.get(b.suggestionId) || 'Unbekanntes Gerät',
    inventoryNumber: machineNumbers.get(b.suggestionId) ?? null,
    startTime: b.startTime.toISOString(),
    endTime: b.endTime.toISOString(),
    note: b.note,
    status: b.status,
  }));

  const myActive = bookings.filter(b => b.userId === session.user.id).length;
  const machinesOut = bookable.map(m => ({ ...m, locked: machinesLocked.get(m.id) ?? false }));
  return NextResponse.json({ machines: machinesOut, bookings, myActiveCount: myActive, maxActive: MAX_ACTIVE_BOOKINGS_PER_USER });
}

async function handlePOST(request: Request) {
  const body = await request.json();
  const session = await getSession();
  if (!session) throw new AccessError(401, 'Bitte erneut anmelden.');

  if (typeof body.suggestionId !== 'string' || !body.suggestionId) throw new AccessError(400, 'Bitte ein Gerät auswählen.');
  const start = parseDateTime(body.startTime, 'Startzeit');
  const end = parseDateTime(body.endTime, 'Endzeit');
  const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 500) : null;
  const now = new Date();

  if (!(start > now)) throw new AccessError(400, 'Die Startzeit muss in der Zukunft liegen.');
  if (start.getTime() - now.getTime() > MAX_ADVANCE_MS) throw new AccessError(400, `Buchungen sind maximal ${MAX_ADVANCE_DAYS} Tage im Voraus möglich.`);
  if (!(end > start)) throw new AccessError(400, 'Die Endzeit muss nach der Startzeit liegen.');
  if (end.getTime() - start.getTime() > 24 * 60 * 60 * 1000) throw new AccessError(400, 'Eine Buchung darf maximal 24 Stunden dauern.');

  const machine = await prisma.equipmentSuggestion.findUnique({
    where: { id: body.suggestionId },
    select: { id: true, title: true, status: true },
  });
  if (!machine) throw new AccessError(404, 'Gerät nicht gefunden.');
  if (machine.status !== 'PURCHASED') throw new AccessError(400, 'Dieses Gerät ist noch nicht gekauft.');
  const assignment = await prisma.inventoryAssignment.findUnique({ where: { suggestionId: machine.id } });
  const category = assignment ? await prisma.inventoryCategory.findUnique({ where: { id: assignment.categoryId } }) : null;
  const categoryName = category?.name ?? null;
  if (!isBookable(categoryName)) throw new AccessError(400, 'Dieses Gerät ist nicht über das Buchungssystem buchbar.');

  if (session.user.role !== 'ADMIN') {
    const access = await prisma.machineAccess.findUnique({
      where: { userId_suggestionId: { userId: session.user.id, suggestionId: machine.id } },
      select: { id: true },
    });
    if (!access) throw new AccessError(403, 'Kein Zugang zu dieser Maschine – bitte Einweisung einholen.');
  }

  const mine = await prisma.booking.count({
    where: { userId: session.user.id, status: 'ACTIVE', endTime: { gt: new Date() } },
  });
  if (mine >= MAX_ACTIVE_BOOKINGS_PER_USER) throw new AccessError(409, `Du kannst maximal ${MAX_ACTIVE_BOOKINGS_PER_USER} Zeiten gleichzeitig buchen.`);

  const conflict = await prisma.booking.findFirst({
    where: { suggestionId: machine.id, status: 'ACTIVE', startTime: { lt: end }, endTime: { gt: start } },
    select: { id: true },
  });
  if (conflict) throw new AccessError(409, 'Dieses Gerät ist zu diesem Zeitpunkt bereits gebucht.');

  const created = await prisma.booking.create({
    data: { suggestionId: machine.id, userId: session.user.id, startTime: start, endTime: end, note },
  });

  await prisma.activityLog.create({
    data: {
      userId: session.user.id,
      userName: session.user.name,
      action: 'Buchung angelegt',
      details: `${machine.title}: ${start.toLocaleString('de-DE')} – ${end.toLocaleString('de-DE')}`,
    },
  }).catch(() => {});

  return NextResponse.json({ id: created.id, suggestionId: created.suggestionId, startTime: created.startTime, endTime: created.endTime, status: created.status }, { status: 201 });
}

async function handleDELETE(request: Request) {
  const body = await request.json();
  const session = await getSession();
  if (!session) throw new AccessError(401, 'Bitte erneut anmelden.');
  if (typeof body.id !== 'string' || !body.id) throw new AccessError(400, 'Ungültige Buchung.');
  const booking = await prisma.booking.findUnique({ where: { id: body.id } });
  if (!booking) throw new AccessError(404, 'Buchung nicht gefunden.');
  if (booking.userId !== session.user.id && session.user.role !== 'ADMIN') throw new AccessError(403, 'Nur deine eigenen Buchungen kannst du stornieren.');
  if (booking.status !== 'ACTIVE') throw new AccessError(409, 'Diese Buchung ist bereits storniert.');
  await prisma.booking.update({ where: { id: booking.id }, data: { status: 'CANCELLED', cancelledAt: new Date() } });
  return NextResponse.json({ success: true });
}

export const GET = secureRoute('/api/bookings', handleGET);
export const POST = secureRoute('/api/bookings', handlePOST);
export const DELETE = secureRoute('/api/bookings', handleDELETE);
