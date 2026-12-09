import prisma from '@/lib/prisma';
import {secureRoute, AccessError} from '@/lib/api-access';
import {getSession} from '@/lib/session';
import {boundedForm, field, MAX_PDF} from '@/lib/forum';
import {documentsRoot} from '@/lib/documents';
import {DOCUMENT_CATEGORIES, DOCUMENT_CATEGORY_LABELS, isDocumentCategory} from '@/lib/document-categories';
import {mkdir, writeFile, unlink} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
export const runtime = 'nodejs';
export const GET = secureRoute("/api/documents", async (request: Request) => {
 const records = await prisma.document.findMany({select:{
  id:true,title:true,category:true,description:true,pdfName:true,createdAt:true,updatedAt:true,
  author:{select:{name:true}},
 }});
 const category = new URL(request.url).searchParams.get('category');
 if(category!==null && !isDocumentCategory(category)) throw new AccessError(400,'Bitte eine gültige Kategorie wählen.');
 const documents = records
  .filter(record => category===null || record.category===category)
  .sort((a,b)=>(DOCUMENT_CATEGORIES.indexOf(a.category as typeof DOCUMENT_CATEGORIES[number]) - DOCUMENT_CATEGORIES.indexOf(b.category as typeof DOCUMENT_CATEGORIES[number])) || b.createdAt.getTime()-a.createdAt.getTime() || a.id.localeCompare(b.id))
  .map(record => ({...record, categoryLabel: DOCUMENT_CATEGORY_LABELS[record.category as keyof typeof DOCUMENT_CATEGORY_LABELS] || record.category, authorName: record.author?.name || 'Gelöschtes Mitglied'}));
 return Response.json({documents});
});
export const POST = secureRoute("/api/documents", async (request: Request) => {
 const form = await boundedForm(request);
 const title=field(form.get('title'),160,true), description=field(form.get('description'),2000);
 const category=form.get('category');
 if(!isDocumentCategory(category)) throw new AccessError(400,'Bitte eine gültige Kategorie wählen.');
 const file=form.get('pdf');
 if(!(file instanceof File) || !file.size) throw new AccessError(400,'PDF fehlt.');
 if(file.size>MAX_PDF) throw new AccessError(413,'PDF darf höchstens 10 MB groß sein.');
 const bytes=Buffer.from(await file.arrayBuffer());
 if(file.type!=='application/pdf' || bytes.subarray(0,5).toString()!=='%PDF-') throw new AccessError(400,'Bitte eine gültige PDF-Datei wählen.');
 const pdfKey=randomUUID()+'.pdf';
 const pdfName=file.name.replace(/[\\/\r\n\x00-\x1f]/g,'_').slice(0,180);
 const root=documentsRoot();
 await mkdir(root,{recursive:true});
 const pdfPath=path.join(/* turbopackIgnore: true */ root,pdfKey);
 await writeFile(pdfPath,bytes,{flag:'wx'});
 try {
  const session=await getSession();
  const document=await prisma.document.create({data:{title,category,description,pdfKey,pdfName,authorId:session!.user.id}});
  return Response.json({id:document.id},{status:201});
 }
 catch(error) { await unlink(pdfPath).catch(()=>{}); throw error; }
});