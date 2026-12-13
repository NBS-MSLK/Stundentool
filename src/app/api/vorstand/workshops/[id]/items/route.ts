import prisma from '@/lib/prisma';
import {secureRoute, AccessError} from '@/lib/api-access';
import {field} from '@/lib/forum';

export const runtime = 'nodejs';
type Context = {params: Promise<{id: string}>};

export const POST = secureRoute("/api/vorstand/workshops/[id]/items", async (request: Request, context: Context) => {
 const {id} = await context.params;
 const workshop = await prisma.workshop.findUnique({where: {id}, select: {id: true}});
 if (!workshop) throw new AccessError(404, 'Workshop nicht gefunden.');
 const body = await request.json() as Record<string, unknown>;
 const text = field(body.text, 500, true);
 const item = await prisma.workshopItem.create({data: {workshopId: id, text}});
 return Response.json({item}, {status: 201});
});