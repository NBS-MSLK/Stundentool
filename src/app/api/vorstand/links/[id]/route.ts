import prisma from '@/lib/prisma';
import {secureRoute, AccessError} from '@/lib/api-access';
import {field} from '@/lib/forum';
import {normalizeUrl} from '@/lib/vorstand-categories';

export const runtime = 'nodejs';
type Context = {params: Promise<{id: string}>};

async function existing(id: string) {
 const link = await prisma.fundingLink.findUnique({where: {id}, select: {id: true}});
 if (!link) throw new AccessError(404, 'Link nicht gefunden.');
}

export const PUT = secureRoute("/api/vorstand/links/[id]", async (request: Request, context: Context) => {
 const {id} = await context.params;
 await existing(id);
 const body = await request.json() as Record<string, unknown>;
 const data: Record<string, unknown> = {};
 if (body.title !== undefined) data.title = field(body.title, 160, true);
 if (body.url !== undefined) {
  const url = normalizeUrl(body.url);
  if (!url) throw new AccessError(400, 'Bitte eine gültige http- oder https-Adresse angeben.');
  data.url = url;
 }
 if (body.programId !== undefined) {
  if (!body.programId) data.programId = null;
  else {
   const program = await prisma.fundingProgram.findUnique({where: {id: String(body.programId)}, select: {id: true}});
   if (!program) throw new AccessError(404, 'Förderprogramm nicht gefunden.');
   data.programId = program.id;
  }
 }
 const link = await prisma.fundingLink.update({where: {id}, data, include: {program: {select: {id: true, title: true}}}});
 return Response.json({link});
});

export const DELETE = secureRoute("/api/vorstand/links/[id]", async (_request: Request, context: Context) => {
 const {id} = await context.params;
 await existing(id);
 await prisma.fundingLink.delete({where: {id}, select: {id: true}});
 return Response.json({ok: true});
});