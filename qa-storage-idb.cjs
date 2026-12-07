/* Offline v1.3 storage regression. Only a fresh temporary Edge profile and synthetic inputs. */
'use strict';
const {clickLauncher} = require('./test-ui.cjs');
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
(async()=>{
 const dir=path.resolve(process.argv[2]||'.'),html=fs.readFileSync(path.join(dir,'index.html'));
 const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(req.url==='/seed'?'<title>seed</title>':html);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const home='http://127.0.0.1:'+server.address().port;
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'svg-idb-edge-'));console.log('Isolated Edge storage checks');
 const legacy={draft:'legacy-0001',rev:'revision-0001',template:'ab'.repeat(16),svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 30"><text id="old-text" x="2" y="20">old-figure</text></svg>'};
 let c,p,errors=[];const external=[];
 const start=async()=>{c=await chromium.launchPersistentContext(profile,{channel:'msedge',headless:true,viewport:{width:1320,height:850},acceptDownloads:true});p=c.pages()[0];p.setDefaultTimeout(10000);p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(home+'/'))external.push(r.url());});};
 const settle=async()=>{await p.waitForFunction(()=>document.querySelector('#personal-dialog')?.getAttribute('aria-busy')!=='true');};
 const oldKey='sketch.personalTemplate.v1.'+legacy.template;
 try{
  await start();await p.goto(home+'/seed');const seed=await p.evaluate(a=>{
   const s=localStorage,d=JSON.stringify({v:1,id:a.draft,rev:a.rev,updated:Date.now(),name:'旧版草稿.svg',svg:a.svg});
   const t=JSON.stringify({v:1,id:a.template,created:Date.now(),name:'老模板',svg:a.svg});
   s.setItem('svg-sketchpad:local-draft:v1:'+a.draft,d);s.setItem('sketch.personalTemplate.v1.'+a.template,t);s.setItem('unrelated-qa','do-not-touch');return t;
  },legacy);
  await p.goto(home+'/');await p.waitForFunction(()=>!!globalThis.sketchLibrary);
  const check=await p.evaluate(async a=>({row:await sketchLibrary.get('draft',a.draft),templates:(await sketchLibrary.list('template')).rows.length}),legacy);
  assert.equal(check.row.svg,legacy.svg);assert.equal(check.row.rev,legacy.rev);assert.equal(check.templates,1);
  await clickLauncher(p, 'drafts');await p.locator('.draft-backup').first().waitFor();const backed=p.waitForEvent('download');await p.locator('.draft-backup').first().click();
  const backup=await backed;assert.match(backup.suggestedFilename(),/草稿\.svg$/);assert.match(fs.readFileSync(await backup.path(),'utf8'),/old-figure/);
  await p.locator('.draft-restore').first().click();await p.waitForFunction(()=>document.querySelector('#stage svg #old-text')?.textContent==='old-figure');
  await clickLauncher(p, 'personal-launcher');await settle();assert.equal(await p.locator('.personal-item').count(),1);
  await p.locator('#personal-delete').click();await p.locator('#personal-delete-confirm').click();await settle();assert.equal(await p.locator('.personal-item').count(),0);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),oldKey),seed);
  await p.reload();assert.equal((await p.evaluate(async()=>await sketchLibrary.list('template'))).rows.length,0); // no resurrection
  await clickLauncher(p, 'personal-launcher');await settle();
  const makeImage=()=>p.evaluate(()=>{
   const canvas=document.createElement('canvas');canvas.width=500;canvas.height=420;
   const g=canvas.getContext('2d'),b=g.createImageData(canvas.width,canvas.height);
   for(let i=0;i<b.data.length;i+=60000)crypto.getRandomValues(b.data.subarray(i,Math.min(i+60000,b.data.length)));
   for(let i=3;i<b.data.length;i+=4)b.data[i]=255;g.putImageData(b,0,0);
   return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 420"><image width="500" height="420" href="'+canvas.toDataURL('image/png')+'"/><text id="sample" x="5" y="25">Sample</text></svg>';
  });
  let logicalBytes=0,first,id;
  for(let i=0;i<7;i++){
   const svg=await makeImage();if(i===0)first=svg;
   logicalBytes+=Buffer.byteLength(svg);
   await p.locator('#personal-file').setInputFiles({name:'图-'+i+'.svg',mimeType:'image/svg+xml',buffer:Buffer.from(svg)});
   await p.waitForFunction(()=>!document.querySelector('#personal-form').hidden&&document.querySelector('#personal-import-preview').naturalWidth>0);
   await p.locator('#personal-save').click();await settle();
   assert.equal(await p.locator('.personal-item').count(),i+1);
   if(i===0)id=await p.locator('.personal-item').first().getAttribute('data-template-id');
  }
  assert.ok(logicalBytes>5*1024*1024);
  await p.locator('#personal-close').click();await p.locator('#file').setInputFiles({name:'large-figure.svg',mimeType:'image/svg+xml',buffer:Buffer.from(first)});
  await p.waitForFunction(()=>!!document.querySelector('#stage svg #sample'));
  // A real UI edit must survive a process restart, independent of the template gallery.
  await p.locator('#layers [data-layer-id="sample"]').click();const input=p.getByRole('textbox',{name:'文字',exact:true});await input.fill('真实保存');await input.press('Tab');
  await p.waitForFunction(()=>document.querySelector('#drafts-indicator').textContent==='已存本机');
  const draft=await p.evaluate(async()=>{const {rows}=await sketchLibrary.list('draft');return rows.find(m=>m.name==='large-figure.svg');});assert.ok(draft);
  const tpl=await p.evaluate(async id=>({name:(await sketchLibrary.get('template',id)).name,count:(await sketchLibrary.list('template')).rows.length}),id);assert.equal(tpl.count,7);
  assert.ok(await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('svg-sketchpad:local-draft:v1:')||k.startsWith('sketch.personalTemplate.v1.')).length===2&&localStorage.getItem('unrelated-qa')==='do-not-touch')); // no mirrors/new writes
  await c.close();c=null;await start();await p.goto(home+'/');
  const after=await p.evaluate(async ({id,draft})=>{
    const t=await sketchLibrary.get('template',id),d=await sketchLibrary.get('draft',draft.id);
    return {name:t.name,len:t.svg.length,count:(await sketchLibrary.list('template')).rows.length,has:d.svg.includes('真实保存'),rev:d.rev};
  },{id,draft});assert.equal(after.name,tpl.name);assert.ok(after.len>256*1024);assert.equal(after.count,7);assert.equal(after.has,true);assert.equal(after.rev,draft.rev);
  // Force a storage exception on the *metadata* write, after updating SVG content: both must roll back.
  const atomic=await p.evaluate(async draft=>{
   const old=await sketchLibrary.get('draft',draft.id),put=IDBObjectStore.prototype.put;let quota=false;
   try{
    IDBObjectStore.prototype.put=function(...args){if(this.name==='items')throw new DOMException('synthetic quota','QuotaExceededError');return put.apply(this,args);};
    await sketchLibrary.putDraft({...draft,svg:'<svg/>',name:'would-overwrite.svg'});
   }catch(e){quota=e.name==='QuotaExceededError';}finally{IDBObjectStore.prototype.put=put;}
   const again=await sketchLibrary.get('draft',draft.id);return quota&&again.rev===old.rev&&again.svg===old.svg;
  },draft);assert.ok(atomic);
  // Simultaneous revisions fork; simultaneous equal template names are serialized.
  const peer=await c.newPage();await peer.goto(home+'/');
  const edits=await Promise.all([p,peer].map((page,i)=>page.evaluate(async ({d,i})=>await sketchLibrary.putDraft({...d,svg:'<svg xmlns="http://www.w3.org/2000/svg"><text>'+i+'</text></svg>'}),{d:draft,i})));
  assert.equal(new Set(edits.map(e=>e.id)).size,2);assert.ok(edits.some(e=>e.id===draft.id));
  const same=await Promise.all([p,peer].map(page=>page.evaluate(async svg=>{try{await sketchLibrary.putTemplate({name:'同名',svg});return true;}catch(e){return false;}},legacy.svg)));assert.deepEqual(same.sort(),[false,true]);await peer.close();
  const limit=await p.evaluate(async()=>{try{await sketchLibrary.putTemplate({name:'过大',svg:'汉'.repeat(1500000)});return false;}catch(e){return /4 MiB/.test(e.message);}});assert.ok(limit);
  await clickLauncher(p, 'personal-launcher');await settle();
  await p.evaluate(()=>{const put=IDBObjectStore.prototype.put;window.endTestQuota=()=>{IDBObjectStore.prototype.put=put;};IDBObjectStore.prototype.put=function(...a){if(this.name==='content')throw new DOMException('synthetic','QuotaExceededError');return put.apply(this,a);};});
  await p.locator('#personal-new').click();await p.locator('#personal-name').fill('空间不足');await p.locator('#personal-save').click();await settle();assert.match(await p.locator('#personal-error').textContent(),/空间不足/);
  await p.evaluate(()=>window.endTestQuota());await p.locator('#personal-close').click();assert.equal(await p.evaluate(k=>localStorage.getItem(k),oldKey),seed);
  // An unavailable database is not a successful save. The retained old copy can still be recovered/exported.
  const locked=await c.newPage();await locked.addInitScript(()=>Object.defineProperty(window,'indexedDB',{get(){throw new DOMException('blocked','SecurityError');}}));
  await locked.goto(home+'/');const fallback=await locked.evaluate(async a=>({info:await sketchLibrary.list('template'),row:await sketchLibrary.get('draft',a.draft)}),legacy);
  assert.match(fallback.info.warning,/IndexedDB 不可用/);assert.ok(fallback.info.rows.every(x=>x.readOnly));assert.equal(fallback.row.svg,legacy.svg);
  assert.equal(await p.evaluate(()=>localStorage.getItem('unrelated-qa')),'do-not-touch');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS: same-origin legacy migration and retained originals; no resurrection; draft backup+restore; '+logicalBytes+' bytes of real image templates; actual Edge restart; large edited draft; concurrent merge/fork; transaction rollback; visible quota and read-only fallback; no external requests.');
 }finally{if(c)await c.close();await new Promise(r=>server.close(r));try{fs.rmSync(profile,{recursive:true,force:true});}catch{}}
})().catch(e=>{console.error(e);process.exitCode=1;});
