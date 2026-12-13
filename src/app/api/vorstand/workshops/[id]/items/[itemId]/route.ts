import prisma from '@/lib/prisma';
import {secureRoute, AccessError} from '@/lib/api-access';
import {field} from '@/lib/forum';

export const runtime = 'nodejs';
type Context = {params: Promise<{id: string; itemId: string}>};

export const PUT = secureRoute("/api/vorstand/workshops/[id]/items/[itemId]", async (request: Request, context: Context) => {
 const {id, itemId} = await context.params;
 const item = await prisma.workshopItem.findFirst({where: {id: itemId, workshopId: id}, select: {id: true}});
 if (!item) throw new AccessError(404, 'Planungs-Punkt nicht gefunden.');
 const body = await request.json() as Record<string, unknown>;
 const data: Record<string, unknown> = {};
 if (body.text !== undefined) data.text = field(body.text, 500, true);
 if (body.done !== undefined) {
  if (typeof body.done !== 'boolean') throw new AccessError(400, 'Ungültiger Wert für „erledigt".');
  data.done = body.done;
 }
 if (!Object.keys(data).length) throw new AccessError(400, 'Keine Änderung übermittelt.');
 const updated = await prisma.workshopItem.update({where: {id: itemId}, data});
 return Response.json({item: updated});
});

export const DELETE = secureRoute("/api/vorstand/workshops/[id]/items/[itemId]", async (_request: Request, context: Context) => {
 const {id, itemId} = await context.params;
 const result = await prisma.workshopItem.deleteMany({where: {id: itemId, workshopId: id}});
 if (!result.count) throw new AccessError(404, 'Planungs-Punkt nicht gefunden.');
 return Response.json({ok: true});
});