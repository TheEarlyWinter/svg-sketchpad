'use strict';
const {clickLauncher} = require('./test-ui.cjs');
const {chromium}=require('playwright-core'),a=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs/promises'),os=require('node:os'),{pathToFileURL}=require('node:url');
(async()=>{
 const b=await chromium.launch({channel:'msedge',headless:true});
 try{
 const p=await b.newPage({viewport:{width:1440,height:960},acceptDownloads:true});p.setDefaultTimeout(7500);
 const dir=process.argv[2];
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(pathToFileURL(path.join(dir,'index.html')).href);
 const data='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720"><rect id="background" x="0" y="0" width="1280" height="720" fill="#f3f8f5"/><rect id="node_a" x="550" y="292" width="120" height="88" rx="8" fill="#487e66"/><text id="caption" x="575" y="342" fill="#fff" font-size="16">A</text></svg>';
 await clickLauncher(p, 'source');await p.locator('#code').fill(data);await p.locator('#apply').click();
 const art=()=>p.evaluate(()=>current()), before=await art(), raw=p.locator('#stage > svg'), hit=raw.locator('#node_a');
 const point=await hit.evaluate(n=>{const q=new DOMPoint(605,322).matrixTransform(n.getScreenCTM());return [q.x,q.y]});
 await p.mouse.move(...point);await p.mouse.wheel(0,-260);
 await p.waitForFunction(()=>document.querySelector('#vp-level').value!=='100%');
 const mapped=await hit.evaluate(n=>{const q=new DOMPoint(605,322).matrixTransform(n.getScreenCTM());return [q.x,q.y]});
 a.ok(Math.hypot(point[0]-mapped[0],point[1]-mapped[1])<1.75,'zoom target slipped');
 await p.keyboard.down('Space');await p.mouse.move(...mapped);await p.mouse.down();await p.mouse.move(mapped[0]+97,mapped[1]+41,{steps:9});await p.mouse.up();await p.keyboard.up('Space');
 const panned=await hit.evaluate(n=>{const q=new DOMPoint(605,322).matrixTransform(n.getScreenCTM());return [q.x,q.y]});
 a.ok(Math.abs(panned[0]-mapped[0]-97)<2);a.ok(Math.abs(panned[1]-mapped[1]-41)<2);
 a.equal(await art(),before);
 const dl=p.waitForEvent('download');await p.locator('#save').click();const event=await dl;const svg=await fs.readFile(await event.path(),'utf8');a.equal(svg,before);a.match(svg,/viewBox="0 0 1280 720"/);
 await p.locator('#vp-fit').click();a.equal(await p.locator('#vp-level').evaluate(x=>x.value),'100%');
 a.deepEqual(errors,[]);
 console.log('PASS: 1280x720 cursor-fixed wheel zoom, space-pan, original serialization and dimensions after download, fit reset.');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
