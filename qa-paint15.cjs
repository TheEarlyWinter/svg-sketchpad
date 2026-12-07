'use strict';
// End-user paths on real Edge using the production offline bundle; no network or arbitrary app-state mutations.
const a=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright-core');
const {clickLauncher}=require('./test-ui.cjs');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const p=await browser.newPage({viewport:{width:1366,height:768}});p.setDefaultTimeout(6500);
  const errors=[],net=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))net.push(r.url())});
  const id=x=>p.locator('#'+x),svg=p.locator('#stage>svg'),node=x=>svg.locator('#'+x),layer=x=>p.locator('#layers button[data-layer-id="'+x+'"]'),paint=id('art-paint'),picker=id('art-color');
  const get=async(n,k)=>node(n).getAttribute(k),cur=()=>p.evaluate(()=>current()),xml=n=>n.evaluate(e=>new XMLSerializer().serializeToString(e));
  await p.goto(pathToFileURL(path.resolve(process.argv[2]||'.','index.html')).href);
  const src='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 180" width="520" height="360"><defs><linearGradient id="tone" x1="10%" x2="85%" spreadMethod="reflect"><stop offset="0" stop-color="#247b89"/><stop offset="42%" style="stop-color:#ff8800;stop-opacity:.5"/><stop offset="1" stop-color="#ff5511"/></linearGradient><linearGradient id="shared" href="#tone" y2="90%"/></defs><rect id="src" x="10" y="10" width="65" height="45" fill="url(#shared)" stroke="#2244aa" stroke-width="3"/><rect id="sibling" x="90" y="10" width="55" height="45" fill="url(#shared)"/><g fill="#08c898"><rect id="solid" x="160" y="10" width="50" height="45"/></g><rect id="target" x="20" y="74" width="65" height="44" stroke="none" fill="#ff0000"/><rect id="locked" x="150" y="70" width="20" height="20" data-sketch-locked="1" fill="#338800"/><text id="a" x="10" y="153" font-size="25">Alpha</text><text id="b" x="145" y="150" font-size="12">Beta</text></svg>';
  const load=async str=>{await clickLauncher(p,'source');await id('code').fill(str);await id('apply').click();await id('dialog').waitFor({state:'hidden'})};await load(src);
  await layer('target').click();a.equal(await id('art-palette').count(),1);a.equal(await p.locator('.inspector input[type=color]:visible').count(),1);
  await id('art-palette-kind').selectOption('muted');await p.locator('#art-swatches button').first().click();a.equal(await get('target','fill'),'#496a81');
  await paint.selectOption('stroke');await picker.fill('#123456');a.equal(await get('target','stroke'),'#123456');await paint.selectOption('fill');
  await id('p15-eyedrop').click();await node('solid').click();await p.waitForFunction(()=>document.querySelector('#stage #target').getAttribute('fill')==='#08c898');
  await id('p15-eyedrop').click();await p.keyboard.press('Escape');a.equal(await id('p15-eyedrop').getAttribute('aria-pressed'),'false');
  const targetState=await cur();await layer('src').click();await id('p15-brush').click();const bb=await node('locked').boundingBox();await p.mouse.click(bb.x+bb.width/2,bb.y+bb.height/2);a.equal(await get('locked','fill'),'#338800');await node('target').click();
  a.match(await get('target','fill'),/^url\(#shared\)$/);a.match(await get('target','stroke-width'),/^3(?:px)?$/);a.equal(await get('target','x'),'20');await id('undo').click();a.equal(await cur(),targetState);
  await layer('a').click();await id('p15-brush').click();await node('b').click();a.equal(await node('b').textContent(),'Beta');a.equal(await node('b').evaluate(n=>getComputedStyle(n).fontSize),'25px');await id('undo').click();
  await layer('src').click();const original=await cur(),shared=await xml(node('shared')),tone=await xml(node('tone'));
  await id('p15-gradient').click();a.equal(await p.locator('#p15-stop-list .p15-stop').count(),3);a.equal(await p.locator('.p15-alpha').nth(1).inputValue(),'50');
  await id('p15-grad-cancel').click();a.equal(await cur(),original);
  await id('p15-gradient').click();await p.locator('.p15-color').nth(1).fill('#abcdef');await id('p15-grad-apply').click();
  const ref=await get('src','fill'),generated=ref.slice(5,-1);a.notEqual(generated,'shared');
  a.equal(await node(generated).getAttribute('x1'),'10%');a.equal(await node(generated).getAttribute('y2'),'90%');a.equal(await node(generated).getAttribute('spreadMethod'),'reflect');
  a.equal(await node(generated).locator('stop').nth(1).getAttribute('stop-color'),'#abcdef');a.equal(await node(generated).locator('stop').nth(1).getAttribute('stop-opacity'),'0.5');
  a.equal(await get('sibling','fill'),'url(#shared)');a.equal(await xml(node('tone')),tone);a.equal(await xml(node('shared')),shared);await id('undo').click();a.equal(await cur(),original);
  await layer('target').click();await id('p15-gradient').click();await id('p15-grad-kind').selectOption('radialGradient');await id('p15-stop-add').click();await p.locator('.p15-color').first().fill('#88aacc');await id('p15-grad-apply').click();
  const g1=(await get('target','fill')).slice(5,-1);a.equal(await node(g1).evaluate(n=>n.localName),'radialGradient');a.equal(await node(g1).locator('stop').count(),3);
  await id('p15-gradient').click();await p.locator('.p15-alpha').first().fill('60');await id('p15-grad-apply').click();a.equal(await svg.locator('[data-sketch-paint="1"]').count(),1);
  const c2=await cur();await load(c2);const g2=(await get('target','fill')).slice(5,-1);a.equal(await node(g2).locator('stop').first().getAttribute('stop-opacity'),'0.6');
  a.deepEqual(errors,[]);a.deepEqual(net,[]);console.log('PASS v1.5: unified selector, canvas pixel sampling, safe style brush with undo, inherited gradient copy-on-write, radial creation, re-edit and SVG round-trip.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});