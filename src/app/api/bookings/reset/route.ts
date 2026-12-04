import { NextResponse } from 'next/server';
import { AccessError, secureRoute } from '@/lib/api-access';
import { getSession } from '@/lib/session';
import prisma from '@/lib/prisma';

async function handlePOST(request: Request) {
  const session = await getSession();
  if (!session) throw new AccessError(401, 'Bitte erneut anmelden.');
  if (session.user.role !== 'ADMIN') throw new AccessError(403, 'Nur der Admin darf abrechnen.');

  let body: { userId?: string; entryId?: string; billed?: boolean } = {};
  try { body = await request.json(); } catch { /* no body */ }

  // Einzelne Buchung umschalten: { entryId, billed }
  if (body.entryId && typeof body.entryId === 'string') {
    const booking = await prisma.booking.findUnique({ where: { id: body.entryId } });
    if (!booking) throw new AccessError(404, 'Buchung nicht gefunden.');
    if (booking.endTime > new Date()) throw new AccessError(409, 'Diese Buchung ist noch nicht beendet.');

    const billed = body.billed !== false;
    const updated = await prisma.booking.update({
      where: { id: booking.id },
      data: { billedAt: billed ? new Date() : null },
    });

    await prisma.activityLog.create({
      data: {
        userId: session.user.id,
        userName: session.user.name,
        action: billed ? 'Abrechnung abgerechnet' : 'Abrechnung storniert',
        details: `${booking.id}: Buchung ${billed ? 'als abgerechnet markiert' : 'wieder offen'}`,
      },
    }).catch(() => {});

    return NextResponse.json({ updated: 1, entryId: booking.id, billedAt: updated.billedAt?.toISOString() ?? null });
  }

  if (!body.userId || typeof body.userId !== 'string') throw new AccessError(400, 'Bitte eine Person oder eine Buchung angeben.');

  const target = await prisma.user.findUnique({ where: { id: body.userId }, select: { id: true, name: true } });
  if (!target) throw new AccessError(404, 'Person nicht gefunden.');

  const now = new Date();
  const result = await prisma.booking.updateMany({
    where: { userId: target.id, endTime: { lt: now }, status: 'ACTIVE', billedAt: null },
    data: { billedAt: now },
  });

  await prisma.activityLog.create({
    data: {
      userId: session.user.id,
      userName: session.user.name,
      action: 'Abrechnung abgerechnet',
      details: `${target.name}: ${result.count} Buchung(en) als abgerechnet markiert`,
    },
  }).catch(() => {});

  return NextResponse.json({ updated: result.count, userName: target.name });
}

export const POST = secureRoute('/api/bookings/reset', handlePOST);
