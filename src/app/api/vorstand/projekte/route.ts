import prisma from '@/lib/prisma';
import {Prisma} from '@prisma/client';
import {secureRoute} from '@/lib/api-access';
import {projectData} from '@/lib/vorstand-api';

export const runtime = 'nodejs';

export const GET = secureRoute("/api/vorstand/projekte", async () => {
 const projects = await prisma.project.findMany({orderBy: {createdAt: 'asc'}});
 return Response.json({projects});
});

export const POST = secureRoute("/api/vorstand/projekte", async (request: Request) => {
 const project = await prisma.project.create({data: projectData(await request.json() as Record<string, unknown>, false) as Prisma.ProjectUncheckedCreateInput});
 return Response.json({project}, {status: 201});
});