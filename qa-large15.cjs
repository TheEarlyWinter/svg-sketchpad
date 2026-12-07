'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright-core'),{clickLauncher}=require('./test-ui.cjs');
(async()=>{
 const b=await chromium.launch({channel:'msedge',headless:true});
 const p=await b.newPage({viewport:{width:1366,height:768},acceptDownloads:true});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));const el=id=>p.locator('#'+id);
 const NS='http://www.w3.org/2000/svg',wrap=body=>'<svg xmlns="'+NS+'" width="800" height="500" viewBox="0 0 800 500">'+body+'</svg>';
 const groups=Array.from({length:4},(_,g)=>'<g id="panel'+g+'">'+Array.from({length:1044},(_,i)=>'<circle id="p'+g+'dot'+i+'" cx="'+(5+i%140*5)+'" cy="'+(10+Math.floor(i/140)*7+g*95)+'" r="1.5" fill="#305242"/>').join('')+'</g>').join('');
 try{
  await p.goto(pathToFileURL(path.join(process.argv[2]||__dirname,'index.html')).href);
  const start=Date.now();await el('file').setInputFiles({name:'four-panels.svg',mimeType:'image/svg+xml',buffer:Buffer.from(wrap(groups))});
  await p.waitForFunction(()=>document.querySelector('#filename').textContent==='four-panels.svg');
  const loadMs=Date.now()-start;assert.equal(await p.locator('#stage >svg *').count()+1,4181);
  const nums=()=>p.locator('#layers [data-layer-id]').count();
  assert.equal(await nums(),4);const expand=p.getByRole('button',{name:'展开 panel0',exact:true});
  const startExpand=Date.now();await expand.click();const expandMs=Date.now()-startExpand;
  assert.equal(await nums(),96);await p.getByRole('button',{name:'下一页',exact:true}).click();
  assert.ok(await p.locator('#layers [data-layer-id="p0dot120"]').isVisible());
  await el('layer-search').fill('p3dot1043');
  const target=p.locator('#layers [data-layer-id="p3dot1043"]');assert.equal(await nums(),2);await target.click();
  const pristine=await p.evaluate(()=>current());assert.ok(!pristine.includes('data-sketch-select'));
  for(let i=0;i<8;i++){await el('layer-name').fill('微调点 '+i);await el('layer-name-save').click()}
  const edited=await p.evaluate(()=>current()),mem=await p.evaluate(()=>({count:past.length,bytes:past.reduce((n,k)=>n+k.insert.byteLength,0)}));
  assert.equal(mem.count,8);assert.ok(mem.bytes<10000,JSON.stringify(mem));assert.notEqual(pristine,edited);
  const startUndo=Date.now();for(let i=0;i<8;i++)await el('undo').click();const undoMs=Date.now()-startUndo;
  assert.equal(await p.evaluate(()=>current()),pristine);for(let i=0;i<8;i++)await el('redo').click();assert.equal(await p.evaluate(()=>current()),edited);
  await clickLauncher(p,'source');await el('code').fill(wrap('<text id="other">another drawing</text>'));await el('apply').click();
  await el('undo').click();assert.equal(await p.evaluate(()=>current()),edited);await el('redo').click();assert.equal(await p.locator('#stage #other').textContent(),'another drawing');
  // Exercise all entry points' shared read budgets, including a mildly large Unicode figure.
  const allowances=await p.evaluate(()=>{
   const w=s=>'<svg xmlns="http://www.w3.org/2000/svg">'+s+'</svg>';
   const valid=cleaned(w('<desc>'+'a'.repeat(4*1024*1024)+'</desc>')).r;
   const rejected=s=>{try{cleaned(s);return ''}catch(e){return e.message}};
   return [valid.localName,rejected(w('<g/>'.repeat(20000))),rejected(w('<g>'.repeat(128)+'</g>'.repeat(128))),rejected(w('<desc>'+'光'.repeat(6*1024*1024)+'</desc>'))];
  });assert.equal(allowances[0],'svg');assert.match(allowances[1],/20,000/);assert.match(allowances[2],/128/);assert.match(allowances[3],/16 MiB/);
  await el('file').setInputFiles({name:'over-budget.svg',mimeType:'image/svg+xml',buffer:Buffer.from(wrap('<g/>'.repeat(20000)))});
  await p.waitForFunction(()=>document.querySelector('#discard-dialog').open);await el('discard-confirm').click();await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('20,000'));assert.equal(await p.locator('#stage #other').textContent(),'another drawing');
  assert.deepEqual(errors,[]);console.log('PASS large15: 4 x 1044 shapes, 4181 elements; 96 rows/page and collapsed groups; undo/redo, replacement and bounded import. '+JSON.stringify({loadMs,expandMs,undo8Ms:undoMs,deltaBytes:mem.bytes}));
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
