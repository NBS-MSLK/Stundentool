import prisma from '@/lib/prisma';
import {secureRoute, AccessError} from '@/lib/api-access';
import {field} from '@/lib/forum';
import {normalizeUrl} from '@/lib/vorstand-categories';

export const runtime = 'nodejs';

export const GET = secureRoute("/api/vorstand/links", async () => {
 const links = await prisma.fundingLink.findMany({
  include: {program: {select: {id: true, title: true}}},
  orderBy: {createdAt: 'asc'},
 });
 return Response.json({links});
});

export const POST = secureRoute("/api/vorstand/links", async (request: Request) => {
 const body = await request.json() as Record<string, unknown>;
 const title = field(body.title, 160, true);
 const url = normalizeUrl(body.url);
 if (!url) throw new AccessError(400, 'Bitte eine gültige http- oder https-Adresse angeben.');
 let programId: string | null = null;
 if (body.programId) {
  const program = await prisma.fundingProgram.findUnique({where: {id: String(body.programId)}, select: {id: true}});
  if (!program) throw new AccessError(404, 'Förderprogramm nicht gefunden.');
  programId = program.id;
 }
 const link = await prisma.fundingLink.create({data: {title, url, programId}, include: {program: {select: {id: true, title: true}}}});
 return Response.json({link}, {status: 201});
});