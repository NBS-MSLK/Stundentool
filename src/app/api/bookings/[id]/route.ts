import { NextResponse } from 'next/server';
import { AccessError, secureRoute } from '@/lib/api-access';
import { getSession } from '@/lib/session';
import prisma from '@/lib/prisma';
import { isUVCategory } from '@/lib/rates';

async function handlePUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) throw new AccessError(401, 'Bitte erneut anmelden.');
  const params = await context.params;
  const booking = await prisma.booking.findUnique({ where: { id: params.id } });
  if (!booking) throw new AccessError(404, 'Buchung nicht gefunden.');

  const now = new Date();
  if (booking.endTime > now) throw new AccessError(409, 'Diese Buchung ist noch nicht beendet.');
  if (booking.status === 'CANCELLED') throw new AccessError(409, 'Diese Buchung ist storniert und nicht editierbar.');

  const isAdmin = session.user.role === 'ADMIN';
  if (!isAdmin) {
    if (booking.userId !== session.user.id) throw new AccessError(403, 'Nur deine eigenen Buchungen kannst du bearbeiten.');
    if (booking.editCount >= 1) throw new AccessError(409, 'Diese Buchung wurde bereits einmal bearbeitet.');
  }

  const body = await request.json().catch(() => ({}));
  const next: { actualEndTime?: Date | null; inkMl?: number | null; note?: string | null } = {};

  if (body.actualEndTime !== undefined) {
    if (body.actualEndTime === null) {
      next.actualEndTime = null;
    } else {
      const d = new Date(body.actualEndTime);
      if (isNaN(d.getTime())) throw new AccessError(400, 'Ungültige Endzeit.');
      if (d < booking.startTime) throw new AccessError(400, 'Die tatsächliche Endzeit darf nicht vor der Startzeit liegen.');
      if (d > now) throw new AccessError(400, 'Die tatsächliche Endzeit darf nicht in der Zukunft liegen.');
      next.actualEndTime = d;
    }
  }
  if (body.inkMl !== undefined) {
    if (body.inkMl === null || body.inkMl === '') {
      next.inkMl = null;
    } else {
      const n = Number(body.inkMl);
      if (!isFinite(n) || n < 0 || n > 10000) throw new AccessError(400, 'Ungültige Tintenmenge.');
      next.inkMl = n;
    }
  }
  if (body.note !== undefined) {
    next.note = typeof body.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 500) : null;
  }

  // Kategorie ermitteln (für UV-Tinte-Validierung)
  const assignment = await prisma.inventoryAssignment.findUnique({ where: { suggestionId: booking.suggestionId } });
  const category = assignment ? await prisma.inventoryCategory.findUnique({ where: { id: assignment.categoryId } }) : null;
  const isUV = isUVCategory(category?.name ?? null);
  if (!isUV && next.inkMl != null) throw new AccessError(400, 'Tinte ist nur beim UV-Drucker relevant.');

  const changed = next.actualEndTime !== undefined || next.inkMl !== undefined || next.note !== undefined;
  if (!changed) throw new AccessError(400, 'Nichts zu ändern.');

  const updated = await prisma.booking.update({
    where: { id: booking.id },
    data: { ...next, editCount: booking.editCount + 1 },
  });

  await prisma.activityLog.create({
    data: {
      userId: session.user.id,
      userName: session.user.name,
      action: 'Buchung korrigiert',
      details: `${booking.id}: ${isUV ? `Tinte ${next.inkMl ?? '–'} ml` : ''}${next.actualEndTime ? ` Ende ${new Date(next.actualEndTime).toLocaleString('de-DE')}` : ''}`,
    },
  }).catch(() => {});

  return NextResponse.json({
    id: updated.id,
    actualEndTime: updated.actualEndTime ? updated.actualEndTime.toISOString() : null,
    inkMl: updated.inkMl,
    editCount: updated.editCount,
    note: updated.note,
  });
}

async function handleDELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) throw new AccessError(401, 'Bitte erneut anmelden.');
  if (session.user.role !== 'ADMIN') throw new AccessError(403, 'Nur der Admin darf Buchungen löschen.');

  const { id } = await context.params;
  const booking = await prisma.booking.findUnique({ where: { id } });
  if (!booking) throw new AccessError(404, 'Buchung nicht gefunden.');

  await prisma.booking.delete({ where: { id } });

  await prisma.activityLog.create({
    data: {
      userId: session.user.id,
      userName: session.user.name,
      action: 'Buchung gelöscht',
      details: `Buchung ${id} (${booking.suggestionId}) gelöscht`,
    },
  }).catch(() => {});

  return NextResponse.json({ deleted: true, id });
}

export const PUT = secureRoute('/api/bookings/[id]', handlePUT);
export const DELETE = secureRoute('/api/bookings/[id]', handleDELETE);
