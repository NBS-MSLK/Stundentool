import prisma from '@/lib/prisma';
import {Prisma} from '@prisma/client';
import {secureRoute} from '@/lib/api-access';
import {programData} from '@/lib/vorstand-api';

export const runtime = 'nodejs';

export const GET = secureRoute("/api/vorstand/foerderprogramme", async () => {
 const programs = await prisma.fundingProgram.findMany({
  include: {
   links: {orderBy: {createdAt: 'asc'}},
   docs: {select: {id: true, title: true, pdfName: true, createdAt: true}, orderBy: {createdAt: 'asc'}},
   _count: {select: {workshops: true}},
  },
  orderBy: {createdAt: 'asc'},
 });
 return Response.json({programs});
});

export const POST = secureRoute("/api/vorstand/foerderprogramme", async (request: Request) => {
 const program = await prisma.fundingProgram.create({data: programData(await request.json(), false) as Prisma.FundingProgramUncheckedCreateInput});
 return Response.json({program}, {status: 201});
});