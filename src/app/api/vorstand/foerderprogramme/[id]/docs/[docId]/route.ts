import prisma from '@/lib/prisma';
import {secureRoute, AccessError} from '@/lib/api-access';
import {unlink} from 'node:fs/promises';
import path from 'node:path';
import {vorstandDocsRoot} from '@/lib/vorstand';
import {isValidPdfKey} from '@/lib/documents';

export const runtime = 'nodejs';
type Context = {params: Promise<{id: string; docId: string}>};

export const DELETE = secureRoute("/api/vorstand/foerderprogramme/[id]/docs/[docId]", async (_request: Request, context: Context) => {
 const {id, docId} = await context.params;
 const pdfKey = await prisma.$transaction(async tx => {
  const doc = await tx.fundingDoc.findFirst({where: {id: docId, programId: id}, select: {pdfKey: true}});
  if (!doc) throw new AccessError(404, 'Dokument nicht gefunden.');
  await tx.fundingDoc.delete({where: {id: docId}, select: {id: true}});
  return doc.pdfKey;
 });
 if (isValidPdfKey(pdfKey)) {
  try { await unlink(path.join(/* turbopackIgnore: true */ vorstandDocsRoot(), pdfKey)); }
  catch (error) {
   if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Could not remove funding doc PDF', error);
  }
 }
 return Response.json({ok: true});
});