import { NextResponse } from 'next/server';
import { AccessError, secureRoute } from '@/lib/api-access';
import { getSession } from '@/lib/session';
import prisma from '@/lib/prisma';

async function handlePOST() {
  const session = await getSession();
  if (!session) throw new AccessError(401, 'Bitte erneut anmelden.');
  if (session.user.role !== 'ADMIN') throw new AccessError(403, 'Nur der Admin darf abrechnen.');

  const now = new Date();
  const result = await prisma.booking.updateMany({
    where: { endTime: { lt: now }, status: 'ACTIVE', billedAt: null },
    data: { billedAt: now },
  });

  await prisma.activityLog.create({
    data: {
      userId: session.user.id,
      userName: session.user.name,
      action: 'Abrechnung abgerechnet',
      details: `${result.count} Buchungen als abgerechnet markiert`,
    },
  }).catch(() => {});

  return NextResponse.json({ updated: result.count });
}

export const POST = secureRoute('/api/bookings/reset', handlePOST);
