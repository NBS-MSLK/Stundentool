const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const { DatabaseSync } = require('node:sqlite');
const { createHash } = require('node:crypto');
// Exercise real booking route handlers and SQLite, with only Next's request-cookie adapter mocked.
test('booking handlers: permission, validation, limits, conflicts and cancellation', async () => {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'booking-handlers-'));
 process.env.DATABASE_URL='file:'+path.join(dir,'test.sqlite').replaceAll('\\','/');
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
 const tokens={};
 for(const [id,role] of [['admin','ADMIN'],['alice','USER'],['bob','USER']]){
  await prisma.user.create({data:{id,name:id,role}});
  tokens[id]=id==='admin'?'a'.repeat(64):id==='alice'?'b'.repeat(64):'c'.repeat(64);
  await prisma.session.create({data:{tokenHash:createHash('sha256').update(tokens[id]).digest('hex'),userId:id,expiresAt:new Date(Date.now()+3*24*60*60*1000)}});
 }
 const category=await prisma.inventoryCategory.create({data:{name:'3D-Drucker'}});
 const otherCategory=await prisma.inventoryCategory.create({data:{name:'Sonstig'}});
 const alice=await prisma.user.findUnique({where:{id:'alice'}});
 const purchased=await prisma.equipmentSuggestion.create({data:{categoryId:(await prisma.equipmentCategory.create({data:{title:'Cat',creatorId:alice.id}})).id,title:'H2C 3D-Drucker',creatorId:alice.id,creatorName:alice.name,status:'PURCHASED'}});
 const other=await prisma.equipmentSuggestion.create({data:{categoryId:(await prisma.equipmentCategory.create({data:{title:'Cat2',creatorId:alice.id}})).id,title:'Sonstiges Gerät',creatorId:alice.id,creatorName:alice.name,status:'PURCHASED'}});
 const pending=await prisma.equipmentSuggestion.create({data:{categoryId:(await prisma.equipmentCategory.create({data:{title:'Cat3',creatorId:alice.id}})).id,title:'Noch nicht gekauft',creatorId:alice.id,creatorName:alice.name,status:'PROPOSED'}});
 await prisma.inventoryAssignment.create({data:{suggestionId:purchased.id,categoryId:category.id}});
 await prisma.inventoryAssignment.create({data:{suggestionId:other.id,categoryId:otherCategory.id}});
 await prisma.inventoryNumber.create({data:{suggestionId:purchased.id}});
 // Seit "Einweisungspflicht" (93594b0) verlangt die Route einen Maschinenzugang
 // pro buchendem Nutzer – alice bucht, bob triggert den Konflikt-Check.
 await prisma.machineAccess.create({data:{userId:'alice',suggestionId:purchased.id}});
 await prisma.machineAccess.create({data:{userId:'bob',suggestionId:purchased.id}});
 const routes=require('../src/app/api/bookings/route.ts');
 async function call(handler,who,{body,method='GET'}={}){
  token=who?tokens[who]:undefined;
  const headers={origin:'http://localhost'};
  if(body)headers['content-type']='application/json';
  return handler(new Request('http://localhost/api/bookings',{method,headers,body:body?JSON.stringify(body):undefined}));
 }
 const start=new Date(Date.now()+3600*1000).toISOString();
 const end=new Date(Date.now()+5*3600*1000).toISOString();
 assert.equal((await call(routes.GET)).status,401);
 const machines=await (await call(routes.GET,'alice')).json();
 assert.equal(machines.machines.length,1);
 assert.equal(machines.machines[0].title,'H2C 3D-Drucker');
 assert.equal(machines.machines[0].inventoryNumber,1);
 assert.equal(machines.myActiveCount,0);
 assert.equal((await call(routes.POST,'alice',{method:'POST',body:{suggestionId:purchased.id,startTime:'2020-01-01T10:00:00Z',endTime:end}})).status,400);
 assert.equal((await call(routes.POST,'alice',{method:'POST',body:{suggestionId:purchased.id,startTime:new Date(Date.now()+15*24*3600*1000).toISOString(),endTime:new Date(Date.now()+16*24*3600*1000).toISOString()}})).status,400); // > 14 Tage
 assert.equal((await call(routes.POST,'alice',{method:'POST',body:{suggestionId:purchased.id,startTime:start,endTime:new Date(Date.now()+3600*1000-30*60*1000).toISOString()}})).status,400); // end < start
 assert.equal((await call(routes.POST,'alice',{method:'POST',body:{suggestionId:other.id,startTime:start,endTime:end}})).status,400); // nicht buchbar
 assert.equal((await call(routes.POST,'alice',{method:'POST',body:{suggestionId:pending.id,startTime:start,endTime:end}})).status,400); // nicht gekauft
 const made=await call(routes.POST,'alice',{method:'POST',body:{suggestionId:purchased.id,startTime:start,endTime:end,note:'3D-Druck'}});
 assert.equal(made.status,201,await made.clone().text());
 const {id:firstId}=await made.json();
 assert.equal(await prisma.booking.count(),1);
 assert.equal((await call(routes.POST,'bob',{method:'POST',body:{suggestionId:purchased.id,startTime:start,endTime:end}})).status,409); // Konflikt
 const made2=await call(routes.POST,'alice',{method:'POST',body:{suggestionId:purchased.id,startTime:new Date(Date.now()+26*3600*1000).toISOString(),endTime:new Date(Date.now()+30*3600*1000).toISOString()}});
 assert.equal(made2.status,201,await made2.clone().text());
 assert.equal((await call(routes.POST,'alice',{method:'POST',body:{suggestionId:purchased.id,startTime:new Date(Date.now()+30*3600*1000).toISOString(),endTime:new Date(Date.now()+34*3600*1000).toISOString()}})).status,409); // max 2 gleichzeitig
 const after=await (await call(routes.GET,'alice')).json();
 assert.equal(after.myActiveCount,2);
 assert.equal(after.bookings.length,2);
 assert.equal((await call(routes.DELETE,'bob',{method:'DELETE',body:{id:firstId}})).status,403); // fremde Buchung
 assert.equal((await call(routes.DELETE,'alice',{method:'DELETE',body:{id:firstId}})).status,200);
 assert.equal(await prisma.booking.count({where:{status:'ACTIVE'}}),1);
 assert.equal((await call(routes.DELETE,'alice',{method:'DELETE',body:{id:firstId}})).status,409); // schon storniert
 const final=await (await call(routes.GET,'alice')).json();
 assert.equal(final.myActiveCount,1);
 await prisma.$disconnect();
});
