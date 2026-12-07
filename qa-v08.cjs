const {chromium}=require('playwright-core'), assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), os=require('node:os'), {pathToFileURL}=require('node:url');
const dir=process.argv[2], remote=process.env.SKETCH_CDP;
(async()=>{
 const browser=remote?await chromium.connectOverCDP(remote):await chromium.launch({channel:'msedge',headless:true});
 try {
 const page=remote?browser.contexts()[0].pages()[0]:await (await browser.newContext({viewport:{width:1300,height:830},acceptDownloads:true})).newPage();
 const errors=[], requests=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith('http://mygo.localhost/'))requests.push(r.url())});
 if(remote)await page.reload();else await page.goto(pathToFileURL(path.join(dir,'index.html')).href);
 const el=id=>page.locator('#'+id), stage=page.locator('#stage>svg');
 const source='<svg xmlns="http://www.w3.org/2000/svg" width="500" height="300" viewBox="0 0 120 120"><rect id="sample" x="10" y="10" width="100" height="100" fill="#ff0000"/><text x="40" y="50">测试</text></svg>';
 await el('file').setInputFiles({name:'画稿.svg',mimeType:'image/svg+xml',buffer:Buffer.from(source)});
 await stage.locator('#sample').waitFor();
 const markup=await stage.evaluate(s=>s.outerHTML);
 const size=async expected=>assert.match(await el('export-summary').textContent(),expected);
 const open=async()=>{await el('export-options').click();await el('export-dialog').waitFor()};
 const download=async(id,suffix)=>{
  const pending=page.waitForEvent('download',{timeout:15000}); await el(id).click(); const d=await pending;
  const out=path.join(os.tmpdir(),'svg-v08-qa-'+suffix);await d.saveAs(out);
  return {name:d.suggestedFilename(),bytes:fs.readFileSync(out)};
 };
 const pixel=async b=>page.evaluate(async encoded=>{
  const i=new Image();i.src='data:image/png;base64,'+encoded;await i.decode();
  const c=document.createElement('canvas');c.width=i.naturalWidth;c.height=i.naturalHeight;
  const x=c.getContext('2d');x.drawImage(i,0,0);return [...x.getImageData(0,0,1,1).data,...x.getImageData(c.width/2,c.height*0.75,1,1).data];
 },b.toString('base64'));
 const png=(d,w,h)=>{assert.equal(d.bytes.readUInt32BE(16),w);assert.equal(d.bytes.readUInt32BE(20),h)};
 await open();await size(/1000 × 600/);assert.equal(await el('export-name').inputValue(),'画稿');
 await el('export-size').selectOption('original');await size(/500 × 300/);
 await el('export-name').fill('   ');assert.ok(await el('export-go').isDisabled());
 await el('export-name').fill('一图:测试.png');
 await el('export-size').selectOption('custom');
 for(const value of ['','0','4097','12.5']){await el('export-edge').fill(value);assert.ok(await el('export-go').isDisabled());}
 await el('export-edge').fill('1200');await size(/一图-测试\.png · 1200 × 720/);
 if(!remote)await page.screenshot({path:path.join(os.tmpdir(),'SVG-Sketchpad-v08-settings.png')});
 const clear=await download('export-go','clear.png');assert.equal(clear.name,'一图-测试.png');png(clear,1200,720);assert.deepEqual(await pixel(clear.bytes),[0,0,0,0,255,0,0,255]);
 await open();await el('export-size').selectOption('custom');await el('export-edge').fill('800');await el('export-background').selectOption('white');
 const white=await download('export-go','white.png');png(white,800,480);assert.deepEqual(await pixel(white.bytes),[255,255,255,255,255,0,0,255]);
 await open();await el('export-size').selectOption('custom');await el('export-edge').fill('9999');
 await el('export-format').selectOption('svg');assert.equal(await el('export-png-settings').isVisible(),false);
 await el('export-name').fill('CON.svg');await size(/图稿-CON\.svg/);
 const vector=await download('export-go','editable.svg');assert.equal(vector.name,'图稿-CON.svg');assert.match(vector.bytes.toString(),/id="sample"/);
 await open();await page.keyboard.press('Escape');assert.equal(await el('export-dialog').isVisible(),false);assert.equal(await stage.evaluate(s=>s.outerHTML),markup);
 assert.ok(await el('undo').isDisabled());
 const quick=await download('png','quick.png');png(quick,1000,600);
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
 console.log('PASS: filenames, export settings, SVG/PPT PNG, validation, output dimensions and RGBA, accessible cancel, unchanged canvas, quick export and offline');
 } finally {if(!remote) await browser.close()}
})().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)});

