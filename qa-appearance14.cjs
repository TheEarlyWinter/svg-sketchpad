// Acceptance tests on actual Edge, without network or experimental CSS features.
const {chromium}=require('playwright-core'),a=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 const p=await browser.newPage({viewport:{width:1340,height:900}});p.setDefaultTimeout(5500);const errs=[],net=[];
 p.on('pageerror',e=>errs.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))net.push(r.url())});
 await p.goto(pathToFileURL(path.join(path.resolve(process.argv[2]||'.'),'index.html')).href);
 const L=id=>p.locator('#'+id), view=L('stage').locator(':scope > svg'), N=id=>view.locator('#'+id), layer=id=>p.locator('#layers button[data-layer-id="'+id+'"]');
 const palette=()=>L('art-palette-kind'), txt=L('ap14-text-value'), modal=L('ap14-text-dialog');
 const source=L('source'), code=L('code');
 const test='<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480"><rect id="plate" x="21" y="39" width="175" height="75" rx="0" fill="#acbde0" stroke="#212d44" stroke-width="2"/><text id="sample" x="180" y="220" font-size="24" fill="#20312c"><title>标签</title>玻璃转化</text><text id="styled" x="300" y="180" font-size="28"><tspan style="font-style:italic;fill:#b83842">trans</tspan> T</text><text id="math" font-size="20"><tspan id="protected" x="310" y="330" fill="#116655">G0</tspan><tspan x="380" y="325" font-style="italic">C0</tspan></text><use id="linked" href="#protected" transform="translate(0 35)"/><rect id="locked" data-sketch-locked="1" x="480" y="40" width="80" height="65" fill="#121212"/></svg>';
 const z=()=>view.evaluate(n=>{const c=n.cloneNode(true);for(const e of c.querySelectorAll('[data-sketch-select]'))e.removeAttribute('data-sketch-select');return new XMLSerializer().serializeToString(c)});
 async function load(src){
  if(!(await source.isVisible()))await L('b14-advanced-toggle').click();
  await source.click();
  await code.fill(src);await L('apply').click();await L('dialog').waitFor({state:'hidden'});
 }
 async function setValue(id,x){await L(id).fill(String(x));}
 async function pickRange(i,j){await txt.evaluate((e,[i,j])=>{e.focus();e.setSelectionRange(i,j)},[i,j]);}
 async function open(id){await layer(id).click();await L('ap14-text-open').click();await modal.waitFor({state:'visible'});}
 async function run(k,i,j){await pickRange(i,j);await L('ap14-run-'+k).click();}
 async function apply(){await L('ap14-text-apply').click();await modal.waitFor({state:'hidden'});}
 // In this horizontal LTR fixture SVG anchors align typographic advances, not
 // glyph bounds: an italic CJK glyph can extend past a perfectly aligned pen.
 async function assertRowAnchors(text,mode,expectedX){
  await p.evaluate(()=>document.fonts.ready.then(()=>undefined));
  const rows=await text.evaluate(t=>[...t.querySelectorAll('[data-sketch-line]')].map(row=>{
   const n=row.getNumberOfChars(),first=row.getStartPositionOfChar(0),last=row.getEndPositionOfChar(n-1),b=row.getBBox();
   return {label:row.textContent,anchor:getComputedStyle(row).textAnchor,start:first.x,end:last.x,y:first.y,
    length:row.getComputedTextLength(),boxRight:b.x+b.width};
  }));
  const info=JSON.stringify(rows);a.equal(rows.length,3,info);
  for(const r of rows){
   a.equal(r.anchor,mode,info);a.ok(r.length>0,info);
   a.ok(Math.abs(r.end-r.start-r.length)<0.1,info);
   const x=mode==='middle'?(r.start+r.end)/2:r.end;
   a.ok(Math.abs(x-expectedX)<0.1,info);
  }
  return rows;
 }
 await load(test);
 await layer('plate').click();
 await L('art-paint').selectOption('fill');a.equal(await L('art-color').inputValue(),'#acbde0');await setValue('art-color','#5470a1');
 await L('art-paint').selectOption('stroke');a.equal(await L('art-color').inputValue(),'#212d44');await setValue('art-color','#f05010');
 await L('art-paint').selectOption('fill');
 a.equal(await N('plate').getAttribute('fill'),'#5470a1');a.equal(await N('plate').getAttribute('stroke'),'#f05010');
 await palette().selectOption('muted');await p.locator('#art-swatches button').first().click();a.equal(await N('plate').getAttribute('fill'),'#496a81');
 await setValue('ap14-rx',18);await setValue('ap14-opacity',48);
 a.equal(await N('plate').getAttribute('rx'),'18');a.equal(await N('plate').getAttribute('opacity'),'0.48');
 await L('ap14-dash').click();a.equal(await N('plate').getAttribute('stroke-dasharray'),'6 4');
 await L('undo').click();a.equal(await N('plate').getAttribute('stroke-dasharray'),null);
 await layer('locked').click();a.equal(await L('ap14-appearance').count(),0);
 const before=await z();
 await open('sample');await txt.fill('Tg 温度\n反应更长\n10−5');
 await run('sub',1,2);await run('super',13,15);await run('bold',3,5);await run('italic',6,10);
 await L('ap14-text-align-middle').click();
 await pickRange(15,15);await modal.locator('[data-symbol="°C"]').click();a.ok((await txt.inputValue()).endsWith('°C'));
 await L('ap14-local-undo').click();a.ok(!(await txt.inputValue()).endsWith('°C'));await L('ap14-local-redo').click();
 await p.waitForFunction(()=>document.querySelector('#ap14-text-preview text')?.getAttribute('text-anchor')==='middle');
 a.equal(await z(),before); // preview isn't the document.
 await apply();
 const sample=N('sample');
 a.equal(await sample.getAttribute('text-anchor'),'middle');a.equal(await sample.locator('title').textContent(),'标签');
 a.equal(await sample.locator('[data-sketch-line]').count(),3);
 a.equal(await sample.locator('tspan[baseline-shift="sub"]').textContent(),'g');
 a.ok(await sample.locator('tspan[baseline-shift="super"]').count());
 a.equal(await sample.locator('tspan[font-weight="700"]').textContent(),'温度');
 a.equal(await sample.locator('tspan[font-style="italic"]').textContent(),'反应更长');
 a.match(await sample.textContent(),/°C/);
 const geometry=await assertRowAnchors(sample,'middle',180);
 a.ok(geometry[1].y>geometry[0].y+10&&geometry[2].y>geometry[1].y+10,JSON.stringify(geometry));
 await L('undo').click();a.equal(await z(),before);await L('redo').click();
 const saved=await z();await load(saved);a.equal(await sample.locator('[baseline-shift="sub"]').textContent(),'g');
 await open('sample');await run('reset',1,2);await L('ap14-text-cancel').click();a.equal(await sample.locator('[baseline-shift="sub"]').textContent(),'g');
 await open('sample');await run('reset',1,2);await apply();a.equal(await sample.locator('[baseline-shift="sub"]').count(),0);
 // Opposite anchor and a linked shape/API re-positioning maintain aligned, separately measured lines.
 a.ok(await L('ap14-align-end').isEnabled());await L('ap14-align-end').click();
 const right=await assertRowAnchors(sample,'end',180);
 console.log('Edge '+browser.version()+' | end anchors '+JSON.stringify(right.map(r=>r.end))+' | glyph-box right edges '+JSON.stringify(right.map(r=>r.boxRight)));
 const reposition=await sample.evaluate(t=>{
  const api=globalThis.sketchAppearanceText;api.reposition(t,241.123456123,259.562311682);
  const old=t.outerHTML;for(let i=0;i<60;i++)api.reposition(t,241.123456123,259.562311682);
  return [t.outerHTML===old,[...t.querySelectorAll('[data-sketch-line]')].map(x=>x.getAttribute('x')),api.plain(t)]
 });
 a.equal(reposition[0],true);a.equal(new Set(reposition[1]).size,1);a.match(reposition[2],/Tg 温度\n反应更长\n10−5°C/);
 await assertRowAnchors(sample,'end',241.123456123);
 // Preserve imported style when modifying another run, and preserve IDs and coordinates when editing imported math/linked glyphs.
 await open('styled');await run('sub',6,7);await apply();
 a.equal(await N('styled').locator('tspan[style*="fill"]').evaluate(e=>getComputedStyle(e).fill),'rgb(184, 56, 66)');
 a.equal(await N('styled').locator('[baseline-shift=sub]').textContent(),'T');
 await open('math');a.ok(await L('ap14-text-align-start').isDisabled());a.equal(await L('ap14-text-part').locator('option').count(),2);
 await L('ap14-text-part').selectOption('0');await run('sub',1,2);await apply();
 a.equal(await N('protected').getAttribute('x'),'310');a.equal(await N('protected').getAttribute('y'),'330');
 a.equal(await N('protected').locator('tspan').getAttribute('baseline-shift'),'sub');
 a.equal(await N('linked').getAttribute('href'),'#protected');
 a.deepEqual(errs,[]);a.deepEqual(net,[]);console.log('PASS appearance14: fill/stroke/color presets, radius/opacity/dash, rich row geometry, Unicode symbol, range bold/italic/sub/sup, one-step undo & round trip, preserve imported runs and IDs, no network');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
