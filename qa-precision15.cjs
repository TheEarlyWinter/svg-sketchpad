'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright-core');
const {clickLauncher}=require('./test-ui.cjs');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});try{
 const page=await browser.newPage({viewport:{width:1460,height:980},acceptDownloads:true});
 const errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});page.setDefaultTimeout(6500);
 await page.goto(pathToFileURL(path.join(path.resolve(process.argv[2]||'.'),'index.html')).href);
 const L=k=>page.locator('#'+k),view=L('stage').locator(':scope>svg'),N=k=>view.locator('#'+k);
 const xml=()=>view.evaluate(n=>{const c=n.cloneNode(true);for(const s of c.querySelectorAll('[data-sketch-select]'))s.removeAttribute('data-sketch-select');return new XMLSerializer().serializeToString(c)});
 const input='<svg xmlns="http://www.w3.org/2000/svg" width="550" height="350" viewBox="0 0 550 350"><text id="captionQ" x="25" y="25" font-size="18"><tspan font-weight="700">prefix </tspan>base</text><g id="transGroup" transform="translate(20 70) rotate(12)"><polyline id="polyQ" transform="scale(1.35 .8)" points="25,40 95,35 160,83 120,96" stroke="#273d48" fill="none"/></g><polygon id="gonQ" points="230,110 252,159 200,145" fill="#cceadf"/><path id="curveQ" d="m 310 100 c 10 60 60 -35 80 40" fill="none" stroke="#303030"/><path id="quadQ" d="M 250 230 q 30 -60 90 0" stroke="#876a54" fill="none"/><path id="unsupportedQ" d="M100 210 C110 205 125 190 150 210 L178 219" stroke="#999" fill="none"/><polygon id="lockedQ" data-sketch-locked="1" points="35,220 50,240 15,230" fill="#777"/></svg>';
 await clickLauncher(page,'source');await L('code').fill(input);await L('apply').click();await L('dialog').waitFor({state:'hidden'});
 const select=async(id)=>{await L('layer-search').fill(id);const b=page.locator('#layers button[data-layer-id="'+id+'"]').first();await b.click();await L('layer-search').fill('');};
 const hold=async(i,dx,dy)=>{const h=L('p15-geometry-overlay').locator('[data-p15-index="'+i+'"]');await h.waitFor({state:'visible'});const b=await h.boundingBox(),cx=b.x+b.width/2,cy=b.y+b.height/2;await page.mouse.move(cx,cy);await page.mouse.down();await page.mouse.move(cx+dx,cy+dy,{steps:5});};
 const orig=await xml();
 await select('polyQ');await L('p15-geometry-overlay').waitFor({state:'visible'});assert.equal(await page.locator('.p15-point').count(),4);
 const ref=await N('polyQ').evaluate(n=>{const p=n.points.getItem(1);const a=new DOMPoint(p.x,p.y).matrixTransform(n.getScreenCTM()),q=new DOMPoint(a.x+21,a.y-12).matrixTransform(n.getScreenCTM().inverse());return [q.x,q.y];});
 await hold(1,21,-12);await page.mouse.up();const verts=await N('polyQ').evaluate(n=>Array.from(n.points,p=>[p.x,p.y]));
 assert.ok(Math.hypot(verts[1][0]-ref[0],verts[1][1]-ref[1])<1.5,JSON.stringify({verts,ref}));assert.deepEqual(verts[0],[25,40]);assert.deepEqual(verts[2],[160,83]);
 assert.equal(await N('polyQ').getAttribute('transform'),'scale(1.35 .8)');await L('undo').click();assert.equal(await xml(),orig);
 await L('redo').click();assert.notEqual(await xml(),orig);await L('undo').click();
 await select('gonQ');await hold(2,30,-20);await page.keyboard.press('Escape');await page.mouse.up();assert.equal(await xml(),orig);
 const first=L('p15-geometry-overlay').locator('[data-p15-index="0"]');await first.focus();await page.keyboard.press('PageDown');await page.keyboard.press('Shift+ArrowRight');const keyed=await N('gonQ').evaluate(n=>[n.points.getItem(1).x,n.hasAttribute('transform')]);assert.deepEqual(keyed,[262,false]);await L('undo').click();assert.equal(await xml(),orig);await select('gonQ');
 await hold(1,8,8);await page.mouse.up();assert.notEqual(await xml(),orig);await L('undo').click();
 await select('curveQ');await page.locator('.p15-point.p15-control').first().waitFor({state:'visible'});assert.equal(await page.locator('.p15-point.p15-control').count(),2);
 await hold(2,14,-10);await page.mouse.up();let d=await N('curveQ').getAttribute('d');let coords=d.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi).map(Number);assert.equal(coords.length,8);assert.deepEqual(coords.slice(0,4),[310,100,320,160]);assert.deepEqual(coords.slice(-2),[390,140]);assert.notDeepEqual(coords.slice(4,6),[370,65]);
 await L('undo').click();assert.equal(await xml(),orig);await select('quadQ');await page.waitForFunction(()=>document.querySelectorAll('.p15-point.p15-control').length===1);
 await hold(1,-9,12);await page.mouse.up();assert.match(await N('quadQ').getAttribute('d'),/^M250 230 Q/);await L('undo').click();
 await select('unsupportedQ');await L('p15-geometry-overlay').waitFor({state:'hidden'});assert.equal(await xml(),orig);
 const area=L('ap14-text-value');const open=async()=>{await select('captionQ');await L('ap14-text-open').click();};
 const mark=(j,k)=>area.evaluate((el,[i,j])=>{el.focus();el.setSelectionRange(i,j);},[j,k]);
 await open();
 // Replace only the plain suffix, preserving existing rich styling before it.
 const raw='file_name: $T_{g}$ $10^{-5}$ $J\\ cm^{-2}$ $\\Delta T, \\mu$ & <5';await mark(7,11);await page.keyboard.insertText(raw);await mark(7,7+raw.length);await L('p15-formula').click();
 const converted='file_name: Tg 10-5 J cm-2 Δ T, μ & <5';
 assert.equal(await area.inputValue(),'prefix '+converted);await L('ap14-local-undo').click();assert.equal(await area.inputValue(),'prefix '+raw);await L('ap14-local-redo').click();assert.equal(await area.inputValue(),'prefix '+converted);
 await L('ap14-text-apply').click();await L('ap14-text-dialog').waitFor({state:'hidden'});
 const result=await N('captionQ').evaluate(n=>({text:n.textContent,sub:[...n.querySelectorAll('[baseline-shift=sub]')].map(t=>t.textContent),sup:[...n.querySelectorAll('[baseline-shift=super]')].map(t=>t.textContent),prefix:n.querySelector('[font-weight="700"]')?.textContent,html:n.outerHTML}));
 assert.equal(result.text,'prefix '+converted);assert.deepEqual(result.sub,['g']);assert.deepEqual(result.sup,['-5','-2']);assert.equal(result.prefix,'prefix ');assert.match(result.html,/&lt;5/);assert.ok(!(await xml()).includes('p15-'));
 await L('undo').click();assert.equal(await xml(),orig);
 await open();await area.fill('T_g');await mark(0,0);await L('p15-formula').click();assert.equal(await area.inputValue(),'Tg');await area.fill('T_{g');await mark(0,0);await L('p15-formula').click();assert.equal(await area.inputValue(),'T_{g');assert.match(await L('ap14-text-error').textContent(),/右花括号/);await area.fill('$\\frac{a}{b}$');await L('p15-formula').click();assert.match(await L('ap14-text-error').textContent(),/不支持/);await L('ap14-text-cancel').click();assert.equal(await xml(),orig);
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);console.log('PASS: transformed polyline/polygon and cubic/quadratic controls, cancel/undo, untouched complex paths, native formula runs, rich-style preservation, dialog undo/redo and malformed-input rejection');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
