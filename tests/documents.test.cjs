const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const { DatabaseSync } = require('node:sqlite');
const { createHash } = require('node:crypto');
// Exercise real document route handlers and SQLite, with only Next's request-cookie adapter mocked.
test('document handlers: permissions, categories, uploads, replacement and persistence', async () => {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'documents-handlers-'));
 process.env.DATABASE_URL='file:'+path.join(dir,'test.sqlite').replaceAll('\\','/');
 process.env.FORUM_UPLOAD_DIR=path.join(dir,'uploads');
 new DatabaseSync(path.join(dir,'test.sqlite')).close();
 const init=require('node:child_process').spawnSync(process.execPath,['node_modules/prisma/build/index.js','db','push','--skip-generate'],{env:process.env,encoding:'utf8'});
 assert.equal(init.status,0,init.stdout+init.stderr);
 const originalLoad=Module._load;
 let token;
 Module._load=function(name,parent,isMain){
  if(name==='next/headers')return {cookies:async()=>({get:()=>token?{value:token}:undefined})};
  if(name.startsWith('@/'))name=path.join(process.cwd(),'src',name.slice(2));
  return originalLoad.call(this,name,parent,isMain);
 };
 const previousTS=require.extensions['.ts'];
 require.extensions['.ts']=(module,filename)=>module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,filename);
 const prisma=require('../src/lib/prisma.ts').default;
 try {
  const {documentsRoot}=require('../src/lib/documents.ts');
  // Document PDFs live under the upload root: same volume, covered by the nightly backup.
  assert.equal(documentsRoot(),path.join(process.env.FORUM_UPLOAD_DIR,'documents'));
  const configuredUploads=process.env.FORUM_UPLOAD_DIR;
  const originalMode=process.env.NODE_ENV;
  const originalDatabase=process.env.DATABASE_URL;
  try {
   process.env.NODE_ENV='production';
   assert.equal(documentsRoot(),path.join(configuredUploads,'documents'));
   delete process.env.FORUM_UPLOAD_DIR;
   assert.equal(documentsRoot(),path.join(dir,'forum-uploads','documents'));
   process.env.DATABASE_URL='file:./database.sqlite';
   assert.throws(()=>documentsRoot(),/persistent storage/);
  } finally {
   process.env.FORUM_UPLOAD_DIR=configuredUploads;
   process.env.DATABASE_URL=originalDatabase;
   if(originalMode===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=originalMode;
  }
  const script=fs.readFileSync('scripts/prepare-documents.mjs','utf8');
  const statements=[...script.matchAll(/executeRawUnsafe\('([^']+)'\)/g)].map(m=>m[1]);
  assert.ok(statements.length>=1);
  for(const sql of statements)await prisma.$executeRawUnsafe(sql);
  for(const sql of statements)await prisma.$executeRawUnsafe(sql); // idempotent preparation
  const tokens={};
  for(const [id,role] of [['admin','ADMIN'],['alice','USER'],['bob','USER']]){
   await prisma.user.create({data:{id,name:id,role}});
   tokens[id]=id==='admin'?'a'.repeat(64):id==='alice'?'b'.repeat(64):'c'.repeat(64);
   await prisma.session.create({data:{tokenHash:createHash('sha256').update(tokens[id]).digest('hex'),userId:id,expiresAt:new Date(Date.now()+36e5)}});
  }
  const list=require('../src/app/api/documents/route.ts');
  const detail=require('../src/app/api/documents/[id]/route.ts');
  const pdf=require('../src/app/api/documents/[id]/pdf/route.ts');
  async function call(handler,who,{id,body,method='GET',origin='http://localhost',query=''}={}){
   token=tokens[who];const headers={origin};
   if(body&&!(body instanceof FormData))headers['content-type']='application/json';
   return handler(new Request('http://localhost/api/documents'+(id?'/'+id:'')+query,{method,headers,body:body instanceof FormData?body:body?JSON.stringify(body):undefined}),{params:Promise.resolve({id})});
  }
  const metaForm=(title='Beitrittsordnung',category='ORDUNGEN',description='Stand Dezember 2026')=>{const f=new FormData();f.set('title',title);f.set('category',category);f.set('description',description);return f;};
  const withPdf=(f,bytes='%PDF-1.4\n%%EOF',name='dokument.pdf')=>{f.set('pdf',new Blob([bytes],{type:'application/pdf'}),name);return f;};
  // Authentication and permissions
  assert.equal((await call(list.GET)).status,401);
  assert.equal((await call(list.POST,'alice',{method:'POST',body:withPdf(metaForm())})).status,403);
  assert.equal((await call(list.POST,'admin',{method:'POST',body:withPdf(metaForm()),origin:'https://evil.example'})).status,403);
  // Input validation
  assert.equal((await call(list.POST,'admin',{method:'POST',body:withPdf(metaForm('Titel','BOGUS'))})).status,400);
  const noCategory=metaForm();noCategory.delete('category');
  assert.equal((await call(list.POST,'admin',{method:'POST',body:withPdf(noCategory)})).status,400);
  const noTitle=metaForm();noTitle.delete('title');
  assert.equal((await call(list.POST,'admin',{method:'POST',body:withPdf(noTitle)})).status,400);
  assert.equal((await call(list.POST,'admin',{method:'POST',body:metaForm()})).status,400); // PDF fehlt
  assert.equal((await call(list.POST,'admin',{method:'POST',body:withPdf(metaForm(),'keine pdf')})).status,400);
  assert.equal((await call(list.POST,'admin',{method:'POST',body:withPdf(metaForm(),'x'.repeat(10*1024*1024+1))})).status,413);
  // Create and store on the volume
  const made=await call(list.POST,'admin',{method:'POST',body:withPdf(metaForm())});
  assert.equal(made.status,201,await made.clone().text());
  const {id}=await made.json();
  const stored=await prisma.document.findUnique({where:{id}});
  assert.equal(fs.readFileSync(path.join(documentsRoot(),stored.pdfKey),'utf8'),'%PDF-1.4\n%%EOF');
  // List: every member may read; Ordnungen first, newest first afterwards
  const second=await call(list.POST,'admin',{method:'POST',body:withPdf(metaForm('Einladung MV 2027','VERSAMMLUNGEN'))});
  assert.equal(second.status,201);
  const secondId=(await second.json()).id;
  let listed=await (await call(list.GET,'alice')).json();
  assert.equal(listed.documents.length,2);
  assert.equal(listed.documents[0].title,'Beitrittsordnung');
  assert.equal(listed.documents[1].title,'Einladung MV 2027');
  assert.equal(listed.documents[0].categoryLabel,'Ordnungen & Satzungen');
  assert.equal(listed.documents[0].authorName,'admin');
  assert.equal(JSON.stringify(listed).includes('pdfKey'),false);
  const filtered=await (await call(list.GET,'bob',{query:'?category=FORMULARE'})).json();
  assert.equal(filtered.documents.length,0);
  assert.equal((await call(list.GET,'bob',{query:'?category=GIBT ES NICHT'})).status,400);
  // PDF delivery
  assert.equal((await call(pdf.GET,undefined,{id})).status,401);
  const downloaded=await call(pdf.GET,'alice',{id});
  assert.equal(downloaded.status,200);
  assert.equal(await downloaded.text(),'%PDF-1.4\n%%EOF');
  assert.equal(downloaded.headers.get('content-type'),'application/pdf');
  assert.match((await call(pdf.GET,'alice',{id,query:'?download=1'})).headers.get('content-disposition'),/^attachment/);
  assert.equal((await call(pdf.GET,'bob',{id:'gibt-es-nicht'})).status,404);
  // Metadata edit: admin only, PDF untouched
  assert.equal((await call(detail.PUT,'alice',{id,method:'PUT',body:withPdf(metaForm('Neu'))})).status,403);
  assert.equal((await call(detail.PUT,'admin',{id,method:'PUT',body:metaForm('Beitrittsordnung 2027')})).status,200);
  let current=await prisma.document.findUnique({where:{id}});
  assert.equal(current.title,'Beitrittsordnung 2027');
  assert.equal(current.pdfKey,stored.pdfKey);
  // Move between categories; invalid categories are rejected
  assert.equal((await call(detail.PUT,'admin',{id,method:'PUT',body:metaForm('Beitrittsordnung 2027','ARCHIV')})).status,200);
  current=await prisma.document.findUnique({where:{id}});
  assert.equal(current.category,'ARCHIV');
  assert.equal((await call(detail.PUT,'admin',{id,method:'PUT',body:withPdf(metaForm('x','GIBT ES NICHT'))})).status,400);
  // PDF replacement: requires a file, deletes the old one, keeps metadata
  const pdfOnly=new FormData();pdfOnly.set('pdfOnly','true');
  assert.equal((await call(detail.PUT,'admin',{id,method:'PUT',body:pdfOnly})).status,400);
  const replaceForm=()=>{const f=new FormData();f.set('pdfOnly','true');f.set('pdf',new Blob(['%PDF-1.4\nReplacement\n%%EOF'],{type:'application/pdf'}),'neu.pdf');return f;};
  assert.equal((await call(detail.PUT,'alice',{id,method:'PUT',body:replaceForm()})).status,403);
  assert.equal((await call(detail.PUT,'admin',{id,method:'PUT',body:replaceForm()})).status,200);
  current=await prisma.document.findUnique({where:{id}});
  assert.notEqual(current.pdfKey,stored.pdfKey);
  assert.equal(current.title,'Beitrittsordnung 2027'); // metadata untouched
  assert.equal(fs.existsSync(path.join(documentsRoot(),stored.pdfKey)),false);
  assert.equal(fs.readFileSync(path.join(documentsRoot(),current.pdfKey),'utf8'),'%PDF-1.4\nReplacement\n%%EOF');
  // Restore scenario: file missing -> 404, replacement fixes it
  fs.unlinkSync(path.join(documentsRoot(),current.pdfKey));
  assert.equal((await call(pdf.GET,'alice',{id})).status,404);
  const restoreForm=new FormData();
  restoreForm.set('pdfOnly','true');
  restoreForm.set('pdf',new Blob(['%PDF-1.4\nWiederhergestellt\n%%EOF'],{type:'application/octet-stream'}),'wiederhergestellt.pdf');
  assert.equal((await call(detail.PUT,'admin',{id,method:'PUT',body:restoreForm})).status,200);
  const restored=await prisma.document.findUnique({where:{id}});
  assert.equal(await (await call(pdf.GET,'alice',{id})).text(),'%PDF-1.4\nWiederhergestellt\n%%EOF');
  // Concurrency: a conflicting write between read and update -> 409, new file is cleaned up
  const realUpdateMany = prisma.document.updateMany.bind(prisma.document);
  prisma.document.updateMany = async () => ({ count: 0 });
  try {
   assert.equal((await call(detail.PUT,'admin',{id,method:'PUT',body:withPdf(metaForm('Konflikt'))})).status,409);
  } finally {
   prisma.document.updateMany = realUpdateMany;
  }
  assert.equal(fs.readdirSync(documentsRoot()).length,2); // Dokument + zweites Dokument, kein Verwaister
  // Delete: permissions and file removal
  assert.equal((await call(detail.DELETE,undefined,{id,method:'DELETE'})).status,401);
  assert.equal((await call(detail.DELETE,'alice',{id,method:'DELETE'})).status,403);
  assert.equal((await call(detail.DELETE,'admin',{id,method:'DELETE',origin:'https://evil.example'})).status,403);
  assert.equal((await call(detail.DELETE,'admin',{id,method:'DELETE'})).status,200);
  assert.equal(await prisma.document.findUnique({where:{id}}),null);
  assert.equal(fs.existsSync(path.join(documentsRoot(),restored.pdfKey)),false);
  assert.equal((await call(detail.DELETE,'admin',{id,method:'DELETE'})).status,404);
  // Deleted authors don't break the list
  await prisma.user.create({data:{id:'carol',name:'carol',role:'USER'}});
  const orphan=await prisma.document.create({data:{title:'Altbestand',category:'ARCHIV',description:'',pdfKey:'00000000-0000-0000-0000-000000000001.pdf',pdfName:'alt.pdf',authorId:'carol'}});
  await prisma.user.delete({where:{id:'carol'}});
  const afterUserGone=await (await call(list.GET,'bob')).json();
  assert.equal(afterUserGone.documents.find(d=>d.id===orphan.id).authorName,'Gelöschtes Mitglied');
  // Cleanup
  assert.equal((await call(detail.DELETE,'admin',{id:secondId,method:'DELETE'})).status,200);
  await prisma.document.delete({where:{id:orphan.id}});
  assert.equal(fs.readdirSync(documentsRoot()).length,0);
 } finally {await prisma.$disconnect();Module._load=originalLoad;if(previousTS)require.extensions['.ts']=previousTS;else delete require.extensions['.ts'];}
});