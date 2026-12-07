'use strict';
// node qa-panel15.cjs [directory containing the built offline index.html]
const {chromium}=require('playwright-core'),A=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {clickLauncher}=require('./test-ui.cjs');
function specimen(i,extra=0){
  const color=['#d90022','#2277dd','#239d42','#9c30a8'][i];
  return {name:'panel-'+(i+1)+'.svg',mimeType:'image/svg+xml',buffer:Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100" height="60" viewBox="5 7 100 60">'+
    '<defs><linearGradient id="tone"><stop stop-color="'+color+'"/><stop offset="1" stop-color="'+color+'"/></linearGradient><linearGradient id="linked" xlink:href="#tone"/><clipPath id="crop"><rect x="5" y="7" width="100" height="60"/></clipPath><rect id="dot" x="11" y="11" width="2" height="2"/></defs>'+
    '<g id="axis" clip-path="url(#crop)"><rect id="band" x="5" y="7" width="100" height="60" style="fill:url(#linked)"/><use xlink:href="#dot"/><text id="legend" x="7" y="20" font-family="serif">T<tspan font-style="italic" baseline-shift="sub">g</tspan></text></g>'+
    '<path d="M8 8h1"/>'.repeat(extra)+'</svg>')};
}
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const p=await browser.newPage({viewport:{width:1366,height:768},acceptDownloads:true});p.setDefaultTimeout(12000);
  const errors=[],net=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))net.push(r.url())});
  await p.goto(pathToFileURL(path.resolve(process.argv[2]||'.','index.html')).href);
  const D=k=>p.locator('#panel15-'+k),stage=p.locator('#stage>svg'),curr=()=>p.evaluate(()=>current());
  const advancedOpen=()=>clickLauncher(p,'panel15-open');
  const original=await curr();await advancedOpen();
  const files=[0,1,2,3].map(i=>specimen(i));await D('files').setInputFiles(files);
  await p.waitForFunction(()=>document.querySelector('#panel15-image').naturalWidth>0);
  A.equal(await curr(),original); A.equal(await D('list').locator('li').count(),4);
  await D('preset').selectOption('1x3'); A.equal(await D('create').isDisabled(),true);
  await D('preset').selectOption('custom');await D('rows').fill('5');await D('rows').press('Tab');await D('cols').fill('4');await D('cols').press('Tab');A.match(await D('detail').innerText(),/16 格/);
  await D('rows').fill('1');await D('rows').press('Tab');A.match(await D('detail').innerText(),/1 行 × 4 列/);
  await D('list').getByRole('button',{name:'上移 panel-2',exact:true}).click();A.match(await D('list').locator('li').first().innerText(),/panel-2/);
  await D('preset').selectOption('2x2');await D('font').selectOption('Arial, Helvetica, sans-serif');
  await D('create').click();await D('dialog').waitFor({state:'hidden'});
  A.equal(await stage.getAttribute('width'),'17.8cm');A.equal(await stage.locator('[data-sketch-panel]').count(),4);
  const refs=await stage.evaluate(r=>{
    const panels=[...r.querySelectorAll('g[data-sketch-panel]')],labels=[...r.querySelectorAll('text[data-sketch-panel-label]')],ids=[...r.querySelectorAll('[id]')].map(n=>n.id);
    const resolve=(host,id)=>[...host.querySelectorAll('[id]')].find(n=>n.id===id);
    return {unique:new Set(ids).size===ids.length,labels:labels.map(l=>[l.textContent,l.getAttribute('x'),l.getAttribute('y'),l.getAttribute('data-sketch-locked')]),panels:panels.map(g=>{
      const art=g.querySelector('svg'),band=g.querySelector('rect[data-sketch-label-default="band"]'),ref=band.style.fill.match(/#([^"')]+)/)[1],linked=resolve(art,ref),original=resolve(art,linked.getAttributeNS('http://www.w3.org/1999/xlink','href').slice(1));
      const ownClip=resolve(art,art.querySelector('g[clip-path]').getAttribute('clip-path').match(/#([^"')]+)/)[1]),use=art.querySelector('use'),m=g.getScreenCTM();
      return {tone:original.firstElementChild.getAttribute('stop-color'),own:!!ownClip&&!!resolve(art,use.getAttributeNS('http://www.w3.org/1999/xlink','href').slice(1)),iso:Math.abs(Math.hypot(m.a,m.b)-Math.hypot(m.c,m.d))<1e-5,vb:art.getAttribute('viewBox'),font:art.querySelector('text').style.fontFamily,italic:art.querySelector('tspan').getAttribute('font-style')};
    })};
  });
  A.ok(refs.unique);A.deepEqual(refs.panels.map(g=>g.tone),['#2277dd','#d90022','#239d42','#9c30a8']);
  A.ok(refs.panels.every(g=>g.own&&g.iso&&g.vb==='5 7 100 60'&&g.italic==='italic'&&g.font.includes('Arial')));
  A.deepEqual(refs.labels.map(l=>l[0]),['a','b','c','d']);A.ok(refs.labels.every(l=>l[3]==='1'));
  A.equal(refs.labels[0][1],refs.labels[2][1]);A.equal(refs.labels[0][2],refs.labels[1][2]);A.ok(await p.evaluate(()=>cleaned(current()).stripped===0));
  // Render and download through the public export UI: verify TIFF geometry, DPI and order-specific colored pixels.
  await clickLauncher(p,'export-options');await p.locator('#export-format').selectOption('tiff');await p.locator('#export-size').selectOption('dpi600');
  A.equal(await p.locator('#export-paper').inputValue(),'double');const dl=p.waitForEvent('download');await p.locator('#export-go').click();
  const tif=await fs.readFile(await (await dl).path());A.equal(tif.toString('ascii',0,2),'II');const start=tif.readUInt32LE(4),n=tif.readUInt16LE(start),t={};
  for(let k=0;k<n;k++){const o=start+2+12*k;t[tif.readUInt16LE(o)]=tif.readUInt16LE(o+2)===3&&tif.readUInt32LE(o+4)===1?tif.readUInt16LE(o+8):tif.readUInt32LE(o+8);}
  A.equal(t[256],4205);A.equal(tif.readUInt32LE(t[282]),600);
  const pixel=(x,y)=>{const pos=t[273]+4*(Math.floor(y*t[257])*t[256]+Math.floor(x*t[256]));return Array.from(tif.subarray(pos,pos+4));};
  const ink=(actual,expected)=>A.ok(actual[3]===255&&expected.every((v,i)=>Math.abs(actual[i]-v)<=1),JSON.stringify(actual)); // raster gradient interpolation can round one sRGB level
  ink(pixel(.25,.28),[34,119,221]);ink(pixel(.75,.28),[217,0,34]);
  ink(pixel(.25,.77),[35,157,66]);ink(pixel(.75,.77),[156,48,168]);
  await clickLauncher(p,'export-options');await p.locator('#export-format').selectOption('pdf');
  await p.evaluate(()=>{window.print=()=>{globalThis.__p15Print=true;};});await p.locator('#export-go').click();
  A.ok(await p.evaluate(()=>globalThis.__p15Print));const cdp=await p.context().newCDPSession(p);const r=await cdp.send('Page.printToPDF',{printBackground:true,preferCSSPageSize:true,displayHeaderFooter:false}),pdf=Buffer.from(r.data,'base64').toString('latin1');
  A.match(pdf,/%PDF-/);A.match(pdf,/\/Type\s*\/Font\b/);A.doesNotMatch(pdf,/\/Subtype\s*\/Image\b/);A.equal((pdf.match(/\/Type\s*\/Page\b/g)||[]).length,1);await p.evaluate(()=>dispatchEvent(new Event('afterprint')));
  const initial=await curr();
  await advancedOpen();await D('files').setInputFiles({name:'bad.svg',mimeType:'image/svg+xml',buffer:Buffer.from('not a svg')});await p.waitForFunction(()=>!document.querySelector('#panel15-files').disabled);A.equal(await D('create').isDisabled(),true);
  await D('files').setInputFiles({name:'desc.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><metadata>test</metadata><rect width="10" height="10"/><a><text>unsupported link container</text></a></svg>')});
  await D('loss').waitFor({state:'visible'});A.equal(await D('create').isDisabled(),true);await D('loss').check();A.equal(await D('create').isDisabled(),false);await D('cancel').click();A.equal(await curr(),initial);
  if(await p.evaluate(()=>(globalThis.sketchNodeLimit||3500)>5000)){
    await advancedOpen();await D('files').setInputFiles([0,1,2,3].map(i=>specimen(i,1024)));
    await p.waitForFunction(()=>!document.querySelector('#panel15-create').disabled,undefined,{timeout:20000});
    await D('create').click();A.ok(await stage.locator('path').count()>4000);
  }
  A.deepEqual(errors,[]);A.deepEqual(net,[]);console.log('PASS panel assembler: presets/custom, reversible preview, local SVG sanitization, 4 independent gradients/clip/use IDs, native vectors/rich labels, locked a-d, nonzero-origin fit, 600 DPI physical TIFF pixels and one-page vector PDF.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
