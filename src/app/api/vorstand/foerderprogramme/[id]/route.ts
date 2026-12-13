import prisma from '@/lib/prisma';
import {Prisma} from '@prisma/client';
import {secureRoute, AccessError} from '@/lib/api-access';
import {unlink} from 'node:fs/promises';
import path from 'node:path';
import {vorstandDocsRoot} from '@/lib/vorstand';
import {isValidPdfKey} from '@/lib/documents';
import {programData} from '@/lib/vorstand-api';

export const runtime = 'nodejs';
type Context = {params: Promise<{id: string}>};

async function deletePdfFiles(pdfKeys: string[]) {
 for (const pdfKey of pdfKeys) {
  if (!isValidPdfKey(pdfKey)) continue;
  try { await unlink(path.join(/* turbopackIgnore: true */ vorstandDocsRoot(), pdfKey)); }
  catch (error) {
   if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Could not remove funding doc PDF', error);
  }
 }
}

export const GET = secureRoute("/api/vorstand/foerderprogramme/[id]", async (_request: Request, context: Context) => {
 const {id} = await context.params;
 const program = await prisma.fundingProgram.findUnique({
  where: {id},
  include: {links: {orderBy: {createdAt: 'asc'}}, docs: {orderBy: {createdAt: 'asc'}}, workshops: {select: {id: true, title: true, status: true}}},
 });
 if (!program) throw new AccessError(404, 'Förderprogramm nicht gefunden.');
 return Response.json({program});
});

export const PUT = secureRoute("/api/vorstand/foerderprogramme/[id]", async (request: Request, context: Context) => {
 const {id} = await context.params;
 const existing = await prisma.fundingProgram.findUnique({where: {id}, select: {id: true}});
 if (!existing) throw new AccessError(404, 'Förderprogramm nicht gefunden.');
 const program = await prisma.fundingProgram.update({where: {id}, data: programData(await request.json(), true)});
 return Response.json({program});
});

export const DELETE = secureRoute("/api/vorstand/foerderprogramme/[id]", async (_request: Request, context: Context) => {
 const {id} = await context.params;
 let pdfKeys: string[];
 try {
  pdfKeys = await prisma.$transaction(async tx => {
   const docs = await tx.fundingDoc.findMany({where: {programId: id}, select: {pdfKey: true}});
   await tx.fundingProgram.delete({where: {id}, select: {id: true}});
   return docs.map(doc => doc.pdfKey);
  });
 } catch (error) {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') throw new AccessError(404, 'Förderprogramm nicht gefunden.');
  throw error;
 }
 await deletePdfFiles(pdfKeys);
 return Response.json({ok: true});
});