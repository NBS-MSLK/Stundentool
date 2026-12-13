import prisma from '@/lib/prisma';
import {secureRoute, AccessError} from '@/lib/api-access';
import {workshopData} from '@/lib/vorstand-api';

export const runtime = 'nodejs';
type Context = {params: Promise<{id: string}>};

async function resolveFundingProgram(value: unknown): Promise<string | null> {
 if (!value) return null;
 const program = await prisma.fundingProgram.findUnique({where: {id: String(value)}, select: {id: true}});
 if (!program) throw new AccessError(404, 'Förderprogramm nicht gefunden.');
 return program.id;
}

const include = {items: {orderBy: {createdAt: 'asc'}}, fundingProgram: {select: {id: true, title: true, status: true}}} as const;

export const GET = secureRoute("/api/vorstand/workshops/[id]", async (_request: Request, context: Context) => {
 const {id} = await context.params;
 const workshop = await prisma.workshop.findUnique({where: {id}, include});
 if (!workshop) throw new AccessError(404, 'Workshop nicht gefunden.');
 return Response.json({workshop});
});

export const PUT = secureRoute("/api/vorstand/workshops/[id]", async (request: Request, context: Context) => {
 const {id} = await context.params;
 const existing = await prisma.workshop.findUnique({where: {id}, select: {id: true}});
 if (!existing) throw new AccessError(404, 'Workshop nicht gefunden.');
 const body = await request.json() as Record<string, unknown>;
 const data = workshopData(body, true);
 if (body.fundingProgramId !== undefined) data.fundingProgramId = await resolveFundingProgram(body.fundingProgramId);
 const workshop = await prisma.workshop.update({where: {id}, data, include});
 return Response.json({workshop});
});

export const DELETE = secureRoute("/api/vorstand/workshops/[id]", async (_request: Request, context: Context) => {
 const {id} = await context.params;
 const result = await prisma.workshop.deleteMany({where: {id}});
 if (!result.count) throw new AccessError(404, 'Workshop nicht gefunden.');
 return Response.json({ok: true});
});