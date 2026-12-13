const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const { DatabaseSync } = require('node:sqlite');
const { createHash } = require('node:crypto');
// Exercise real vorstand route handlers and SQLite, with only Next's request-cookie adapter mocked.
test('vorstand handlers: roles, validation, funding docs, projects and workshops', async () => {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vorstand-handlers-'));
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
  const {vorstandDocsRoot}=require('../src/lib/vorstand.ts');
  // Vorstand-PDFs liegen im Unterordner des Forum-Uploads: gleiches Volume, Nächtbackup deckt es ab.
  assert.equal(vorstandDocsRoot(),path.join(process.env.FORUM_UPLOAD_DIR,'vorstand-docs'));
  const configuredUploads=process.env.FORUM_UPLOAD_DIR;
  const originalMode=process.env.NODE_ENV;
  const originalDatabase=process.env.DATABASE_URL;
  try {
   process.env.NODE_ENV='production';
   assert.equal(vorstandDocsRoot(),path.join(configuredUploads,'vorstand-docs'));
   delete process.env.FORUM_UPLOAD_DIR;
   assert.equal(vorstandDocsRoot(),path.join(dir,'forum-uploads','vorstand-docs'));
   process.env.DATABASE_URL='file:./database.sqlite';
   assert.throws(()=>vorstandDocsRoot(),/persistent storage/);
  } finally {
   process.env.FORUM_UPLOAD_DIR=configuredUploads;
   process.env.DATABASE_URL=originalDatabase;
   if(originalMode===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=originalMode;
  }
  const script=fs.readFileSync('scripts/prepare-vorstand.mjs','utf8');
  const statements=[...script.matchAll(/executeRawUnsafe\('([^']+)'\)/g)].map(m=>m[1]);
  assert.ok(statements.length>=1);
  for(const sql of statements)await prisma.$executeRawUnsafe(sql);
  for(const sql of statements)await prisma.$executeRawUnsafe(sql); // idempotente Vorbereitung
  const tokens={};
  for(const [id,role] of [['admin','ADMIN'],['board','VORSTAND'],['alice','USER']]){
   await prisma.user.create({data:{id,name:id,role}});
   tokens[id]=id==='admin'?'a'.repeat(64):id==='board'?'b'.repeat(64):'c'.repeat(64);
   await prisma.session.create({data:{tokenHash:createHash('sha256').update(tokens[id]).digest('hex'),userId:id,expiresAt:new Date(Date.now()+36e5)}});
  }
  const programs=require('../src/app/api/vorstand/foerderprogramme/route.ts');
  const programDetail=require('../src/app/api/vorstand/foerderprogramme/[id]/route.ts');
  const docsUpload=require('../src/app/api/vorstand/foerderprogramme/[id]/docs/route.ts');
  const docsDelete=require('../src/app/api/vorstand/foerderprogramme/[id]/docs/[docId]/route.ts');
  const pdfRoute=require('../src/app/api/vorstand/docs/[docId]/pdf/route.ts');
  const links=require('../src/app/api/vorstand/links/route.ts');
  const linkDetail=require('../src/app/api/vorstand/links/[id]/route.ts');
  const projects=require('../src/app/api/vorstand/projekte/route.ts');
  const projectDetail=require('../src/app/api/vorstand/projekte/[id]/route.ts');
  const workshops=require('../src/app/api/vorstand/workshops/route.ts');
  const workshopDetail=require('../src/app/api/vorstand/workshops/[id]/route.ts');
  const items=require('../src/app/api/vorstand/workshops/[id]/items/route.ts');
  const itemDetail=require('../src/app/api/vorstand/workshops/[id]/items/[itemId]/route.ts');
  async function call(handler,who,urlPath,opts){
   if(opts===undefined&&urlPath&&typeof urlPath==='object'){opts=urlPath;urlPath='';}
   opts=opts||{};
   const {body,method='GET',origin='http://localhost',params={},urlPath:optPath}=opts;
   urlPath=urlPath||optPath||'';
   token=tokens[who];const headers={origin};
   if(body&&!(body instanceof FormData))headers['content-type']='application/json';
   return handler(new Request('http://localhost'+urlPath,{method,headers,body:body instanceof FormData?body:body?JSON.stringify(body):undefined}),{params:Promise.resolve(params)});
  }
  const json=(response)=>response.json();
  // Authentifizierung und Rollen: nur ADMIN und VORSTAND, niemand sonst
  assert.equal((await call(programs.GET,null)).status,401);
  assert.equal((await call(programs.GET,'alice')).status,403);
  assert.equal((await call(programs.POST,'alice',{method:'POST',body:{title:'X'}})).status,403);
  assert.equal((await call(programs.POST,'admin',{method:'POST',body:{title:'X'},origin:'https://evil.example'})).status,403);
  assert.equal((await call(programs.GET,'board')).status,200);
  assert.equal((await call(programs.GET,'admin')).status,200);
  // Eingabevalidierung
  assert.equal((await call(programs.POST,'board',{method:'POST',body:{title:''}})).status,400);
  assert.equal((await call(programs.POST,'board',{method:'POST',body:{title:'Solar',status:'BOGUS'}})).status,400);
  assert.equal((await call(programs.POST,'board',{method:'POST',body:{title:'Solar',amount:'abc'}})).status,400);
  assert.equal((await call(programs.POST,'board',{method:'POST',body:{title:'Solar',deadline:'13.12.2026'}})).status,400);
  // Förderprogramm anlegen
  const made=await call(programs.POST,'board',{method:'POST',body:{title:'Solarförderung 2027',funder:'Land NRW',description:'PV-Anlage für das Dach',status:'PLANNED',amount:'12000.50',deadline:'2027-03-31'}});
  assert.equal(made.status,201,await made.clone().text());
  const program=(await json(made)).program;
  assert.equal(program.status,'PLANNED');
  assert.equal(program.amount,12000.5);
  // PDF-Upload: Ablehnung bei Typ und Größe
  const pdfForm=(title='Antrag',bytes='%PDF-1.4\n%%EOF')=>{const f=new FormData();f.set('title',title);f.set('pdf',new Blob([bytes],{type:'application/pdf'}),'antrag.pdf');return f;};
  assert.equal((await call(docsUpload.POST,'board',{method:'POST',params:{id:program.id},urlPath:`/api/vorstand/foerderprogramme/${program.id}/docs`,body:(()=>{const f=pdfForm();f.set('pdf',new Blob(['kein pdf'],{type:'application/pdf'}),'x.pdf');return f;})()})).status,400);
  const bigForm=pdfForm('Riesig','%PDF-'.padEnd(10*1024*1024+2,'x'));
  assert.equal((await call(docsUpload.POST,'board',{method:'POST',params:{id:program.id},urlPath:`/api/vorstand/foerderprogramme/${program.id}/docs`,body:bigForm})).status,413);
  // PDF-Upload: Erfolg, Datei liegt im Volume-Unterordner
  const uploaded=await call(docsUpload.POST,'board',{method:'POST',params:{id:program.id},urlPath:`/api/vorstand/foerderprogramme/${program.id}/docs`,body:pdfForm('Förderantrag V1')});
  assert.equal(uploaded.status,201,await uploaded.clone().text());
  const doc=(await json(uploaded)).doc;
  const stored=await prisma.fundingDoc.findUnique({where:{id:doc.id}});
  assert.equal(fs.readFileSync(path.join(vorstandDocsRoot(),stored.pdfKey),'utf8'),'%PDF-1.4\n%%EOF');
  // PDF-Auslieferung inline und als Attachment
  const inline=await call(pdfRoute.GET,'board',`/api/vorstand/docs/${doc.id}/pdf`,{params:{docId:doc.id}});
  assert.equal(inline.status,200);
  assert.equal(inline.headers.get('Content-Type'),'application/pdf');
  assert.equal(await inline.text(),'%PDF-1.4\n%%EOF');
  const asDownload=await call(pdfRoute.GET,'board',`/api/vorstand/docs/${doc.id}/pdf?download`,{params:{docId:doc.id}});
  assert.match(asDownload.headers.get('Content-Disposition'),/^attachment/);
  // Links: ungültige URL abgelehnt, gültiger Link mit Programm verknüpft
  assert.equal((await call(links.POST,'board',{method:'POST',body:{title:'Förderung',url:'javascript:alert(1)'}})).status,400);
  const linkMade=await call(links.POST,'board',{method:'POST',body:{title:'NRW-Förderportal',url:'https://foerder.nrw.example/antrag',programId:program.id}});
  assert.equal(linkMade.status,201,await linkMade.clone().text());
  const link=(await json(linkMade)).link;
  assert.equal(link.program.title,'Solarförderung 2027');
  const generic=await call(links.POST,'board',{method:'POST',body:{title:'Bundesportal',url:'https://www.bund.example'}});
  assert.equal(generic.status,201);
  const linkUpdated=await call(linkDetail.PUT,'board',{method:'PUT',params:{id:link.id},urlPath:'/api/vorstand/links/'+link.id,body:{title:'NRW-Förderportal (Stand 12/26)',url:'https://foerder.nrw.example/neu',programId:null}});
  assert.equal(linkUpdated.status,200,await linkUpdated.clone().text());
  assert.equal((await json(linkUpdated)).link.programId,null);
  // Zweiter Link bleibt am Programm hängen → Beziehungsnachweis über die Detail-Abfrage
  const link2=await call(links.POST,'board',{method:'POST',body:{title:'NRW-Förderportal II',url:'https://foerder.nrw.example/zwei',programId:program.id}});
  assert.equal(link2.status,201,await link2.clone().text());
  // Programm aktualisieren, inklusive Beziehungsnachweis
  const updated=await call(programDetail.PUT,'board',{method:'PUT',params:{id:program.id},urlPath:'/api/vorstand/foerderprogramme/'+program.id,body:{status:'SUBMITTED',amount:'15000'}});
  assert.equal(updated.status,200);
  assert.equal((await json(updated)).program.status,'SUBMITTED');
  const detail=await call(programDetail.GET,'board',`/api/vorstand/foerderprogramme/${program.id}`,{params:{id:program.id}});
  const programWithKids=(await json(detail)).program;
  assert.equal(programWithKids.links.length,1);
  assert.equal(programWithKids.docs.length,1);
  // Workshops: Validierung, Anlage mit Förderverknüpfung, Planungs-Punkte
  assert.equal((await call(workshops.POST,'board',{method:'POST',body:{title:'Löten',capacity:'2.5'}})).status,400);
  assert.equal((await call(workshops.POST,'board',{method:'POST',body:{title:'Löten',fundingProgramId:'gibts-nicht'}})).status,404);
  const workshopMade=await call(workshops.POST,'board',{method:'POST',body:{title:'Einführung 3D-Druck',status:'PLANNING',dateProposed:'2027-02-10',location:'MakerSpace Lübbecke',leader:'Enrico',capacity:'12',costEstimate:'80',fundingProgramId:program.id}});
  assert.equal(workshopMade.status,201,await workshopMade.clone().text());
  const workshop=(await json(workshopMade)).workshop;
  assert.equal(workshop.fundingProgram.title,'Solarförderung 2027');
  const itemMade=await call(items.POST,'board',{method:'POST',params:{id:workshop.id},urlPath:`/api/vorstand/workshops/${workshop.id}/items`,body:{text:'Drucker bestellen'}});
  assert.equal(itemMade.status,201,await itemMade.clone().text());
  const item=(await json(itemMade)).item;
  assert.equal(item.done,false);
  const itemToggled=await call(itemDetail.PUT,'board',{method:'PUT',params:{id:workshop.id,itemId:item.id},urlPath:`/api/vorstand/workshops/${workshop.id}/items/${item.id}`,body:{done:true}});
  assert.equal(itemToggled.status,200,await itemToggled.clone().text());
  assert.equal((await json(itemToggled)).item.done,true);
  assert.equal((await call(itemDetail.DELETE,'board',{method:'DELETE',params:{id:workshop.id,itemId:item.id},urlPath:`/api/vorstand/workshops/${workshop.id}/items/${item.id}`})).status,200);
  // Projekte: anlegen, aktualisieren, löschen; Status muss gültig sein
  assert.equal((await call(projects.POST,'board',{method:'POST',body:{title:'Werkbank',status:'BOGUS'}})).status,400);
  const projectMade=await call(projects.POST,'board',{method:'POST',body:{title:'Theken-Ausbau',status:'ACTIVE',budget:'450',responsible:'Nils',deadline:'2027-01-31',notes:'Warten auf Holz'}});
  assert.equal(projectMade.status,201,await projectMade.clone().text());
  const project=(await json(projectMade)).project;
  assert.equal(project.budget,450);
  const projectUpdated=await call(projectDetail.PUT,'board',{method:'PUT',params:{id:project.id},urlPath:'/api/vorstand/projekte/'+project.id,body:{status:'DONE'}});
  assert.equal(projectUpdated.status,200);
  assert.equal((await json(projectUpdated)).project.status,'DONE');
  assert.equal((await call(projectDetail.DELETE,'board',{method:'DELETE',params:{id:project.id},urlPath:'/api/vorstand/projekte/'+project.id})).status,200);
  // Löschen räumt auf: Programm weg → PDF-Datei weg, Workshop verliert die Verknüpfung
  assert.equal((await call(programDetail.DELETE,'board',{method:'DELETE',params:{id:program.id},urlPath:'/api/vorstand/foerderprogramme/'+program.id})).status,200);
  assert.equal(fs.existsSync(path.join(vorstandDocsRoot(),stored.pdfKey)),false);
  const orphan=await call(workshopDetail.GET,'board',`/api/vorstand/workshops/${workshop.id}`,{params:{id:workshop.id}});
  assert.equal((await json(orphan)).workshop.fundingProgramId,null);
  assert.equal((await call(programDetail.DELETE,'board',{method:'DELETE',params:{id:program.id},urlPath:'/api/vorstand/foerderprogramme/'+program.id})).status,404);
  // Letzter Aufräum-Check: Link und Workshop löschen sich sauber
  assert.equal((await call(linkDetail.DELETE,'board',{method:'DELETE',params:{id:link.id},urlPath:'/api/vorstand/links/'+link.id})).status,200);
  assert.equal((await call(workshopDetail.DELETE,'board',{method:'DELETE',params:{id:workshop.id},urlPath:'/api/vorstand/workshops/'+workshop.id})).status,200);
 } finally {
  Module._load=originalLoad;
  if(previousTS)require.extensions['.ts']=previousTS;else delete require.extensions['.ts'];
 }
});