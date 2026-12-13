import prisma from '@/lib/prisma';
import {secureRoute, AccessError} from '@/lib/api-access';
import {boundedForm, field, MAX_PDF} from '@/lib/forum';
import {vorstandDocsRoot} from '@/lib/vorstand';
import {mkdir, writeFile, unlink} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';

export const runtime = 'nodejs';
type Context = {params: Promise<{id: string}>};

export const POST = secureRoute("/api/vorstand/foerderprogramme/[id]/docs", async (request: Request, context: Context) => {
 const {id} = await context.params;
 const program = await prisma.fundingProgram.findUnique({where: {id}, select: {id: true}});
 if (!program) throw new AccessError(404, 'Förderprogramm nicht gefunden.');
 const form = await boundedForm(request);
 const title = field(form.get('title'), 160, true);
 const file = form.get('pdf');
 if (!(file instanceof File) || !file.size) throw new AccessError(400, 'PDF fehlt.');
 if (file.size > MAX_PDF) throw new AccessError(413, 'PDF darf höchstens 10 MB groß sein.');
 const bytes = Buffer.from(await file.arrayBuffer());
 if (file.type !== 'application/pdf' || bytes.subarray(0, 5).toString() !== '%PDF-') throw new AccessError(400, 'Bitte eine gültige PDF-Datei wählen.');
 const pdfKey = randomUUID() + '.pdf';
 const pdfName = file.name.replace(/[\\/\\r\\n\\x00-\\x1f]/g, '_').slice(0, 180);
 const root = vorstandDocsRoot();
 await mkdir(root, {recursive: true});
 const pdfPath = path.join(/* turbopackIgnore: true */ root, pdfKey);
 await writeFile(pdfPath, bytes, {flag: 'wx'});
 try {
  const doc = await prisma.fundingDoc.create({data: {programId: id, title, pdfKey, pdfName}, select: {id: true, title: true, pdfName: true, createdAt: true}});
  return Response.json({doc}, {status: 201});
 } catch (error) {
  await unlink(pdfPath).catch(() => {});
  throw error;
 }
});