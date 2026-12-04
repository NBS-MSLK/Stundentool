import { NextResponse } from 'next/server';
import { AccessError, secureRoute } from '@/lib/api-access';
import { getSession } from '@/lib/session';
import prisma from '@/lib/prisma';
import { bookingCost, bookingMinutes, isUVCategory } from '@/lib/rates';

async function handleGET() {
  const session = await getSession();
  if (!session) throw new AccessError(401, 'Bitte erneut anmelden.');
  const isAdmin = session.user.role === 'ADMIN';

  const now = new Date();
  const past = await prisma.booking.findMany({
    where: {
      endTime: { lt: now },
      ...(isAdmin ? {} : { userId: session.user.id }),
    },
    orderBy: { startTime: 'desc' },
    take: 500,
  });

  const suggestionIds = [...new Set(past.map(b => b.suggestionId))];
  const userIds = [...new Set(past.map(b => b.userId))];
  const [suggestions, users] = await Promise.all([
    prisma.equipmentSuggestion.findMany({ where: { id: { in: suggestionIds } }, select: { id: true, title: true, imageUrl: true, status: true } }),
    prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }),
  ]);
  const titleById = new Map(suggestions.map(s => [s.id, s.title]));
  const imageById = new Map(suggestions.map(s => [s.id, s.imageUrl]));
  const nameById = new Map(users.map(u => [u.id, u.name]));

  // Kategorie je Gerät über InventoryAssignment
  const assignments = suggestionIds.length
    ? await prisma.inventoryAssignment.findMany({ where: { suggestionId: { in: suggestionIds } } })
    : [];
  const categoryIds = [...new Set(assignments.map(a => a.categoryId))];
  const categories = categoryIds.length
    ? await prisma.inventoryCategory.findMany({ where: { id: { in: categoryIds } } })
    : [];
  const categoryNameByAssignment = new Map<string, string | null>();
  const categoryNameById = new Map(categories.map(c => [c.id, c.name]));
  for (const a of assignments) categoryNameByAssignment.set(a.suggestionId, categoryNameById.get(a.categoryId) ?? null);

  const entries = past.map(b => {
    const categoryName = categoryNameByAssignment.get(b.suggestionId) ?? null;
    const isUV = isUVCategory(categoryName);
    const start = new Date(b.startTime);
    const end = new Date(b.endTime);
    const actualEnd = b.actualEndTime ? new Date(b.actualEndTime) : null;
    const cancelled = b.status === 'CANCELLED';
    return {
      id: b.id,
      suggestionId: b.suggestionId,
      userId: b.userId,
      userName: nameById.get(b.userId) || 'Unbekannt',
      machineTitle: titleById.get(b.suggestionId) || 'Unbekanntes Gerät',
      imageUrl: imageById.get(b.suggestionId) ?? null,
      categoryName,
      isUV,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      actualEndTime: actualEnd ? actualEnd.toISOString() : null,
      minutes: bookingMinutes(start, end, actualEnd),
      cost: cancelled ? 0 : bookingCost(categoryName, start, end, actualEnd, b.inkMl),
      inkMl: b.inkMl,
      note: b.note,
      status: b.status,
      editCount: b.editCount,
      billedAt: b.billedAt ? b.billedAt.toISOString() : null,
      createdAt: b.createdAt.toISOString(),
    };
  });

  const total = entries.filter(e => e.status !== 'CANCELLED').reduce((sum, e) => sum + e.cost, 0);
  const unbilledCount = entries.filter(e => e.status !== 'CANCELLED' && !e.billedAt).length;

  return NextResponse.json({
    entries,
    total,
    unbilledCount,
    isAdmin,
    meId: session.user.id,
  });
}

export const GET = secureRoute('/api/bookings/past', handleGET);
