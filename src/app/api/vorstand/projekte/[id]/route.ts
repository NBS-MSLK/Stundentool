import prisma from '@/lib/prisma';
import {secureRoute, AccessError} from '@/lib/api-access';
import {projectData} from '@/lib/vorstand-api';

export const runtime = 'nodejs';
type Context = {params: Promise<{id: string}>};

export const GET = secureRoute("/api/vorstand/projekte/[id]", async (_request: Request, context: Context) => {
 const {id} = await context.params;
 const project = await prisma.project.findUnique({where: {id}});
 if (!project) throw new AccessError(404, 'Projekt nicht gefunden.');
 return Response.json({project});
});

export const PUT = secureRoute("/api/vorstand/projekte/[id]", async (request: Request, context: Context) => {
 const {id} = await context.params;
 const existing = await prisma.project.findUnique({where: {id}, select: {id: true}});
 if (!existing) throw new AccessError(404, 'Projekt nicht gefunden.');
 const project = await prisma.project.update({where: {id}, data: projectData(await request.json() as Record<string, unknown>, true)});
 return Response.json({project});
});

export const DELETE = secureRoute("/api/vorstand/projekte/[id]", async (_request: Request, context: Context) => {
 const {id} = await context.params;
 const result = await prisma.project.deleteMany({where: {id}});
 if (!result.count) throw new AccessError(404, 'Projekt nicht gefunden.');
 return Response.json({ok: true});
});