import { NextResponse } from 'next/server';
import { AccessError, secureRoute } from '@/lib/api-access';
import { getSession } from '@/lib/session';
import { BOOKABLE_CATEGORIES } from '@/lib/bookable';
import prisma from '@/lib/prisma';

async function handleGET() {
  const session = await getSession();
  if (!session) throw new AccessError(401, 'Bitte erneut anmelden.');
  if (session.user.role !== 'ADMIN') throw new AccessError(403, 'Nur für Admins.');

  const machines = await prisma.$queryRaw<Array<{ id: string; title: string; categoryName: string | null }>>`
    SELECT s.id, s.title, c.name AS categoryName
    FROM EquipmentSuggestion s
    LEFT JOIN InventoryAssignment a ON a.suggestionId = s.id
    LEFT JOIN InventoryCategory c ON c.id = a.categoryId
    WHERE s.status = 'PURCHASED'`;
  const bookable = machines.filter(m => m.categoryName && (BOOKABLE_CATEGORIES as readonly string[]).includes(m.categoryName));
  const bookableIds = bookable.map(m => m.id);

  const members = await prisma.user.findMany({
    where: { role: { in: ['USER', 'ADMIN'] } },
    select: { id: true, name: true, role: true },
    orderBy: { name: 'asc' },
  });
  const access = await prisma.machineAccess.findMany({
    where: { suggestionId: { in: bookableIds } },
    select: { userId: true, suggestionId: true },
  });

  return NextResponse.json({ machines: bookable, members, access });
}

async function handlePOST(request: Request) {
  const session = await getSession();
  if (!session) throw new AccessError(401, 'Bitte erneut anmelden.');
  if (session.user.role !== 'ADMIN') throw new AccessError(403, 'Nur für Admins.');

  const body = await request.json().catch(() => ({}));
  if (typeof body.userId !== 'string' || !body.userId) throw new AccessError(400, 'Bitte ein Mitglied angeben.');
  if (typeof body.suggestionId !== 'string' || !body.suggestionId) throw new AccessError(400, 'Bitte ein Gerät angeben.');
  if (body.action !== 'grant' && body.action !== 'revoke') throw new AccessError(400, 'Ungültige Aktion.');

  const member = await prisma.user.findUnique({ where: { id: body.userId }, select: { id: true, name: true, role: true } });
  if (!member) throw new AccessError(404, 'Mitglied nicht gefunden.');
  if (member.role === 'ADMIN') throw new AccessError(400, 'Admins haben automatisch Zugriff auf alle Maschinen.');
  const machine = await prisma.equipmentSuggestion.findUnique({ where: { id: body.suggestionId }, select: { id: true, title: true } });
  if (!machine) throw new AccessError(404, 'Gerät nicht gefunden.');

  if (body.action === 'grant') {
    await prisma.machineAccess.upsert({
      where: { userId_suggestionId: { userId: member.id, suggestionId: machine.id } },
      update: {},
      create: { userId: member.id, suggestionId: machine.id },
    });
  } else {
    await prisma.machineAccess.deleteMany({
      where: { userId: member.id, suggestionId: machine.id },
    });
  }

  await prisma.activityLog.create({
    data: {
      userId: session.user.id,
      userName: session.user.name,
      action: body.action === 'grant' ? 'Zugriff freigeschaltet' : 'Zugriff entzogen',
      details: `${member.name} ↔ ${machine.title}`,
    },
  }).catch(() => {});

  return NextResponse.json({ success: true, userId: member.id, suggestionId: machine.id, action: body.action });
}

export const GET = secureRoute('/api/access', handleGET);
export const POST = secureRoute('/api/access', handlePOST);
