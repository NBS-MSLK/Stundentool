import prisma from '@/lib/prisma';
import {secureRoute, AccessError} from '@/lib/api-access';
import {isValidPdfKey} from '@/lib/documents';
import {vorstandDocsRoot} from '@/lib/vorstand';
import {readFile} from 'node:fs/promises';
import path from 'node:path';

export const runtime = 'nodejs';

export const GET = secureRoute("/api/vorstand/docs/[docId]/pdf", async (request: Request, context: {params: Promise<{docId: string}>}) => {
 const {docId} = await context.params;
 const doc = await prisma.fundingDoc.findUnique({where: {id: docId}, select: {pdfKey: true, pdfName: true}});
 if (!doc || !isValidPdfKey(doc.pdfKey)) throw new AccessError(404, 'PDF nicht gefunden.');
 let bytes;
 try { bytes = await readFile(path.join(/* turbopackIgnore: true */ vorstandDocsRoot(), doc.pdfKey)); }
 catch { throw new AccessError(404, 'PDF-Datei nicht verfügbar.'); }
 const disposition = new URL(request.url).searchParams.has('download') ? 'attachment' : 'inline';
 return new Response(bytes, {headers: {
  'Content-Type': 'application/pdf',
  'Content-Length': String(bytes.length),
  'X-Content-Type-Options': 'nosniff',
  'Content-Disposition': disposition + "; filename=foerderprogramm.pdf; filename*=UTF-8''" + encodeURIComponent(doc.pdfName || 'foerderprogramm.pdf'),
 }});
});