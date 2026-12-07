'use strict';
// node qa-export13.cjs <built application directory> [optional PDF output path]
// SKETCH_CDP=http://127.0.0.1:... also exercises the actual MyGo native download.
const {chromium}=require('playwright-core'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),A=require('node:assert/strict'),zlib=require('node:zlib'),{pathToFileURL}=require('node:url');
(async()=>{
 const native=process.env.SKETCH_CDP,browser=native?await chromium.connectOverCDP(native):await chromium.launch({channel:'msedge',headless:true});
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'sketch-export13-qa-'));
 try{
  const p=native?browser.contexts()[0].pages()[0]:await browser.newPage({viewport:{width:1300,height:840},acceptDownloads:true});
  p.setDefaultTimeout(9000);
  const errors=[],outside=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith('http://mygo.localhost/'))outside.push(r.url());});
  if(native)await p.reload();else await p.goto(pathToFileURL(path.join(process.argv[2]||'.','index.html')).href);
  const el=x=>p.locator('#'+x),stage=p.locator('#stage>svg'),lay=id=>p.locator('#layers [data-layer-id="'+id+'"]'),open=()=>el('export-options').click(),go=el('export-go');
  const raw='<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 300 200"><defs><linearGradient id="blue"><stop stop-color="#00f"/></linearGradient><linearGradient id="paint" href="#blue"/><clipPath id="slice"><rect x="20" y="25" width="35" height="12"/></clipPath><marker id="tip" markerWidth="20" markerHeight="12" refX="0" refY="6" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L20 6L0 12Z"/></marker></defs><rect id="background" width="300" height="200" fill="#f30"/><g transform="translate(35 10)"><g id="probe"><rect clip-path="url(#slice)" x="2" y="1" width="85" height="60" fill="url(#paint)"/><path d="M60 35L100 35" stroke="black" stroke-width="3" marker-end="url(#tip)"/><text x="34" y="58" font-size="12">INK TEST</text></g></g><path id="outside-shape" d="M0 0h12v8H0z"/><use id="instance" href="#outside-shape" x="200" y="150"/><g id="private"><text x="200" y="60">DO_NOT_EXPORT</text></g><g id="invisible" opacity="0"><rect width="100" height="10"/></g></svg>';
  await el('file').setInputFiles({name:'v13.svg',mimeType:'image/svg+xml',buffer:Buffer.from(raw)});await stage.locator('#probe').waitFor();
  await open();await el('export-scope').selectOption('selection');await p.waitForFunction(()=>/没有选中|请先/.test(document.querySelector('#export-summary').textContent));A.equal(await go.isDisabled(),true);await el('export-close').click();
  await lay('invisible').click();await open();await el('export-scope').selectOption('selection');await p.waitForFunction(()=>document.querySelector('#export-summary').textContent.includes('没有可见内容'));A.equal(await go.isDisabled(),true);await el('export-close').click();
  await lay('probe').click();const original=await stage.evaluate(s=>s.outerHTML);
  async function chosen(fmt){await open();await el('export-scope').selectOption('selection');await el('export-format').selectOption(fmt);await p.waitForFunction(()=>!document.querySelector('#export-go').disabled);}
  let browserCDP=null;
  if(native){browserCDP=await browser.newBrowserCDPSession();await browserCDP.send('Browser.setDownloadBehavior',{behavior:'allowAndName',downloadPath:tmp,eventsEnabled:true});}
  async function download(){
   if(!native){const event=p.waitForEvent('download');await go.click();const d=await event;return fs.readFile(await d.path());}
   const event=new Promise((ok,no)=>{let guid=null;const done=x=>{if(x.guid!==guid)return;if(x.state==='completed'||x.state==='canceled'){clearTimeout(timer);browserCDP.off('Browser.downloadWillBegin',begin);browserCDP.off('Browser.downloadProgress',done);if(x.state==='completed')ok(fs.readFile(x.filePath||path.join(tmp,guid)));else no(Error('Native download canceled'));}};
    const begin=x=>{guid=x.guid;};const timer=setTimeout(()=>{no(Error('Native download failed'));},15000);browserCDP.on('Browser.downloadWillBegin',begin);browserCDP.on('Browser.downloadProgress',done);});
   await go.click();return event;
  }
  await chosen('svg');const xml=(await download()).toString();
  for(const id of ['slice','paint','blue','tip','probe'])A.ok(xml.includes('id="'+id+'"'));
  A.doesNotMatch(xml,/DO_NOT_EXPORT|data-sketch-select|data-sketch-overlay|id="background"/);
  const view=xml.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);A.ok(view[0]>=109&&view[0]<=111&&view[1]>=69&&view[1]<=71,JSON.stringify(view));A.ok(view[2]>=199&&view[2]<202&&view[3]>=66&&view[3]<74,JSON.stringify(view));
  await chosen('png');await el('export-size').selectOption('original');const png=await download();A.equal(png.readUInt32BE(16),Math.round(view[2]));A.equal(png.readUInt32BE(20),Math.round(view[3]));A.equal(await stage.evaluate(s=>s.outerHTML),original);
  await chosen('pdf');
  let pdf;
  if(native){A.ok(await p.evaluate(()=>globalThis.sketchExportArt.nativePDF()));pdf=await download();}
  else{
   await p.evaluate(()=>{window.print=()=>{window.__printInvoked=true;};});await go.click();
   A.equal(await p.evaluate(()=>window.__printInvoked),true);
   const c=await p.context().newCDPSession(p);const result=await c.send('Page.printToPDF',{preferCSSPageSize:true,printBackground:true,displayHeaderFooter:false});
   pdf=Buffer.from(result.data,'base64');await p.evaluate(()=>dispatchEvent(new Event('afterprint')));
   A.equal(await el('sketch-print-sheet').count(),0);
  }
  A.match(pdf.toString('latin1',0,6),/%PDF-/);const body=pdf.toString('latin1');
  A.match(body,/\/Type\s*\/Font\b/);A.doesNotMatch(body,/\/Subtype\s*\/Image\b/);A.equal((body.match(/\/Type\s*\/Page\b/g)||[]).length,1);
  const rawStreams=[...body.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].map(m=>{try{return zlib.inflateSync(Buffer.from(m[1],'latin1')).toString('latin1');}catch{return '';}});
  A.ok(rawStreams.some(s=>/\b(?:m|re)\s/.test(s)&&/\b(?:TJ|Tj)\b/.test(s)),'vector path and text operators in PDF');
  if(process.argv[3])await fs.writeFile(process.argv[3],pdf);
  await lay('instance').click();await chosen('svg');const use=(await download()).toString();
  A.match(use,/<use\b[^>]*href="#outside-shape"/);A.match(use,/<defs[^>]*>[\s\S]*id="outside-shape"/);A.doesNotMatch(use,/DO_NOT_EXPORT/);
  await lay('probe').click();await p.keyboard.down('Shift');await lay('instance').click();await p.keyboard.up('Shift');await chosen('svg');
  const both=(await download()).toString();A.match(both,/id="instance"/);A.match(both,/id="probe"/);
  A.deepEqual(errors,[]);A.deepEqual(outside,[]);
  console.log('PASS '+(native?'native MyGo PDF/download':'offline browser print PDF')+': tight painted bounds, clip, marker, inherited transform, linked gradients, external use, multiple/no/invisible selection, transparent PNG dimensions, clean SVG, one-page vector/text PDF, no network.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});