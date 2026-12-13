import prisma from '@/lib/prisma';
import {Prisma} from '@prisma/client';
import {secureRoute, AccessError} from '@/lib/api-access';
import {workshopData} from '@/lib/vorstand-api';

export const runtime = 'nodejs';

async function resolveFundingProgram(value: unknown): Promise<string | null> {
 if (!value) return null;
 const program = await prisma.fundingProgram.findUnique({where: {id: String(value)}, select: {id: true}});
 if (!program) throw new AccessError(404, 'Förderprogramm nicht gefunden.');
 return program.id;
}

export const GET = secureRoute("/api/vorstand/workshops", async () => {
 const workshops = await prisma.workshop.findMany({
  include: {
   items: {orderBy: {createdAt: 'asc'}},
   fundingProgram: {select: {id: true, title: true, status: true}},
  },
  orderBy: {createdAt: 'asc'},
 });
 return Response.json({workshops});
});

export const POST = secureRoute("/api/vorstand/workshops", async (request: Request) => {
 const body = await request.json() as Record<string, unknown>;
 const data = workshopData(body, false);
 data.fundingProgramId = await resolveFundingProgram(body.fundingProgramId);
 const workshop = await prisma.workshop.create({data: data as Prisma.WorkshopUncheckedCreateInput, include: {items: true, fundingProgram: {select: {id: true, title: true, status: true}}}});
 return Response.json({workshop}, {status: 201});
});