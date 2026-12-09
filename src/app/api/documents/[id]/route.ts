import prisma from '@/lib/prisma';
import {secureRoute, AccessError} from '@/lib/api-access';
import {field, boundedForm, MAX_PDF} from '@/lib/forum';
import {documentsRoot, isValidPdfKey} from '@/lib/documents';
import {isDocumentCategory} from '@/lib/document-categories';
import {mkdir, writeFile, unlink} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
export const runtime='nodejs';
type Context={params:Promise<{id:string}>};

async function deletePdf(pdfKey: string | null) {
 if (!isValidPdfKey(pdfKey)) return;
 try {
  await unlink(path.join(/* turbopackIgnore: true */ documentsRoot(), pdfKey));
 } catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
   console.error('Could not remove document PDF', error);
  }
 }
}

export const GET=secureRoute("/api/documents/[id]",async (_request:Request,context:Context)=>{
 const {id}=await context.params;
 const document=await prisma.document.findUnique({where:{id},include:{author:{select:{name:true}}}});
 if(!document) throw new AccessError(404,'Dokument nicht gefunden.');
 return Response.json({document:{...document,authorName:document.author?.name||'Gelöschtes Mitglied'}});
});

export const PUT=secureRoute("/api/documents/[id]",async(request:Request,context:Context)=>{
 const {id}=await context.params;
 const document=await prisma.document.findUnique({where:{id}});
 if(!document) throw new AccessError(404,'Dokument nicht gefunden.');
 const multipart=request.headers.get('content-type')?.startsWith('multipart/form-data');
 const form=multipart?await boundedForm(request):null;
 const pdfOnly = form?.get('pdfOnly') === 'true';
 const body = form ? {title: form.get('title'), category: form.get('category'), description: form.get('description')} : await request.json();
 const details: {title?: string; category?: string; description?: string} = pdfOnly ? {} : {
  title: field(body.title, 160, true),
  description: field(body.description ?? '', 2000),
 };
 const categoryValue = body.category;
 if (categoryValue !== undefined && categoryValue !== null) {
  if (!isDocumentCategory(categoryValue)) throw new AccessError(400,'Bitte eine gültige Kategorie wählen.');
  details.category = categoryValue;
 }
 const file=form?.get('pdf');
 const hasFile = file instanceof File && !!file.size;
 if (pdfOnly && !hasFile) {
  throw new AccessError(400, 'Bitte eine neue PDF-Datei auswählen.');
 }
 let pdfKey:string|undefined, pdfName:string|undefined, newPath:string|undefined;
 if(hasFile) {
  if(file.size>MAX_PDF) throw new AccessError(413,'PDF darf höchstens 10 MB groß sein.');
  const bytes=Buffer.from(await file.arrayBuffer());
  const validType = !file.type || file.type === 'application/pdf' || file.type === 'application/octet-stream';
  if(!validType || bytes.subarray(0,5).toString()!=='%PDF-') throw new AccessError(400,'Bitte eine gültige PDF-Datei wählen.');
  pdfKey=randomUUID()+'.pdf';
  pdfName=file.name.replace(/[\\/\r\n\x00-\x1f]/g,'_').slice(0,180);
  const root=documentsRoot();
  await mkdir(root,{recursive:true});
  newPath=path.join(/* turbopackIgnore: true */ root,pdfKey);
  await writeFile(newPath,bytes,{flag:'wx'});
 }
 try {
  // Optimistic concurrency keeps simultaneous edits from orphaning replacements.
  const attachment = pdfKey ? {pdfKey, pdfName} : {};
  const result=await prisma.document.updateMany({where:{id,updatedAt:document.updatedAt,pdfKey:document.pdfKey},data:{...details,...attachment}});
  if(!result.count) throw new AccessError(409,'Das Dokument wurde inzwischen geändert. Bitte erneut laden.');
 } catch(error) {
  if(newPath) await unlink(newPath).catch(()=>{});
  throw error;
 }
 if (pdfKey) await deletePdf(document.pdfKey);
 return Response.json({ok:true});
});

export const DELETE = secureRoute("/api/documents/[id]", async (_request: Request, context: Context) => {
 const {id} = await context.params;
 const pdfKey = await prisma.$transaction(async tx => {
  const document = await tx.document.findUnique({where: {id}, select: {pdfKey: true}});
  if (!document) throw new AccessError(404, 'Dokument nicht gefunden.');
  await tx.document.delete({where: {id}, select: {id: true}});
  return document.pdfKey;
 });
 await deletePdf(pdfKey);
 return Response.json({ok: true});
});