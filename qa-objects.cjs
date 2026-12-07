const {clickLauncher, openDetails} = require('./test-ui.cjs');
/* Offline browser acceptance test for object geometry, history, structure, locks, source and viewport-aware gestures. */
const {chromium}=require('playwright-core'), assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const b=await chromium.launch({channel:'msedge',headless:true});
 try{
 const p=await b.newPage({viewport:{width:1550,height:1000}});p.setDefaultTimeout(6500);const errs=[];
 p.on('pageerror',e=>errs.push(e.message));
 await p.goto(pathToFileURL(path.join(path.resolve(process.argv[2]||'.'),'index.html')).href);
 const at=i=>p.locator('#'+i), art=at('stage').locator(':scope > svg'), node=i=>art.locator('[id="'+i+'"]'), layer=i=>p.locator('#layers button[data-layer-id="'+i+'"]'),act=(i)=>at('obj-'+i).click();
 const src='<svg xmlns="http://www.w3.org/2000/svg" width="620" height="390" viewBox="0 0 620 390"><defs><linearGradient id="grad"><stop stop-color="#b2e9ca"/></linearGradient></defs><rect id="bg" x="0" y="0" width="620" height="390" fill="#fbfcfa"/><rect id="one" x="70" y="70" width="86" height="49" fill="#32995b"/><rect id="two" x="215" y="88" width="65" height="49" fill="#214855"/><g id="pick" transform="rotate(7 303 112)"><g id="duo"><rect id="seed" x="290" y="50" width="58" height="30" fill="url(#grad)"/><use id="mirror" href="#seed" y="51"/></g></g><g id="target" transform="translate(14 22)"><circle id="dot" cx="418" cy="126" r="33"/></g><g id="styled" fill="#a33" opacity=".5"><rect id="inside" x="40" y="225" width="75" height="32"/></g><path id="path" d="M200 270L290 280L272 320Z" fill="#447b5c"/></svg>';
 async function load(){await clickLauncher(p, 'source');await at('code').fill(src);await at('apply').click();await at('dialog').waitFor({state:'hidden'});}
 async function details(i){await openDetails(p, '#'+i)}
 const staticSvg=()=>art.evaluate(x=>{const c=x.cloneNode(true);for(const e of c.querySelectorAll('[data-sketch-select]'))e.removeAttribute('data-sketch-select');return new XMLSerializer().serializeToString(c)});
 async function numeric(k,v){const f=at('obj-'+k);await f.fill(String(v));await f.press('Enter');}
 const close=(x,y,t=.001)=>assert.ok(Math.abs(x-y)<=t,'expected '+x+' ~ '+y);
 const screen=n=>n.evaluate(el=>{const q=el.getBBox(),p=new DOMPoint(q.x+q.width/2,q.y+q.height/2).matrixTransform(el.getScreenCTM());return [p.x,p.y]});
 async function dragHandle(k,dx,dy){const h=at('obj-handle-'+k);await h.waitFor({state:'visible'});const q=await h.boundingBox();await p.mouse.move(q.x+q.width/2,q.y+q.height/2);await p.mouse.down();await p.mouse.move(q.x+q.width/2+dx,q.y+q.height/2+dy,{steps:8});await p.mouse.up();}
 async function dragLayer(a,b,where){const handle=await p.evaluateHandle(()=>new DataTransfer()),from=layer(a),to=layer(b);
  await from.dispatchEvent('dragstart',{dataTransfer:handle});const rect=await to.boundingBox();
  const args={dataTransfer:handle,clientX:rect.x+5,clientY:rect.y+rect.height*where};await to.dispatchEvent('dragover',args);await to.dispatchEvent('drop',args);await handle.dispose();}
 await load();const orig=await staticSvg();
 await layer('one').click();await numeric('x',77);assert.equal(await node('one').getAttribute('x'),'77');
 await numeric('width',135);assert.equal(await node('one').getAttribute('width'),'135');await numeric('rx',9);assert.equal(await node('one').getAttribute('rx'),'9');
 await numeric('opacity',.52);assert.equal(await node('one').getAttribute('opacity'),'0.52');await numeric('angle',28);close(Number(await at('obj-angle').inputValue()),28);
 const rotated=await staticSvg();await dragHandle('se',31,27);assert.ok(Number(await node('one').getAttribute('width'))>135);
 await at('undo').click();assert.equal(await staticSvg(),rotated);await layer('one').click();const t=await node('one').getAttribute('transform');await dragHandle('rotate',44,8);assert.notEqual(await node('one').getAttribute('transform'),t);
 await load();await details('object-tools');await layer('one').click();await layer('two').click({modifiers:['Shift']});await act('group');
 const group=art.locator('g[data-sketch-select]');assert.deepEqual(await group.locator(':scope > *').evaluateAll(ns=>ns.map(n=>n.id)),['one','two']);await act('ungroup');
 assert.equal(await node('one').evaluate(n=>n.parentElement.localName),'svg');
 await layer('one').click();await act('front');assert.equal(await art.evaluate(s=>s.lastElementChild.id),'one');
 await act('back');assert.equal(await art.evaluate(s=>s.children[0].localName==='defs'&&s.children[1].id),'one');
 await act('up');assert.equal(await node('one').evaluate(n=>n.previousElementSibling.id),'bg');await act('down');assert.equal(await node('one').evaluate(n=>n.previousElementSibling.localName),'defs');
 await layer('duo').click();await p.keyboard.press('Control+c');await p.keyboard.press('Control+v');const clone=art.locator('g[data-sketch-select]');assert.notEqual(await clone.getAttribute('id'),'duo');
 const cr=clone.locator('rect'),cu=clone.locator('use');assert.notEqual(await cr.getAttribute('id'),'seed');assert.equal(await cu.getAttribute('href'),'#'+await cr.getAttribute('id'));assert.equal(await cr.getAttribute('fill'),'url(#grad)');
 await act('source');const chosen=await at('code').evaluate(e=>e.value.slice(e.selectionStart,e.selectionEnd));
 assert.ok(chosen.startsWith('<g id="'+await clone.getAttribute('id')+'"'));assert.ok(chosen.includes(await cr.getAttribute('id')));assert.ok(chosen.endsWith('</g>'));assert.ok(!(await staticSvg()).includes('source-boundary'));await at('cancel').click();
 // Reparent across neutral (but transformed) parents while preserving on-screen position; reject styled ancestor changes.
 const xy=await screen(node('one'));await dragLayer('one','target',.50);assert.equal(await node('one').evaluate(n=>n.parentElement.id),'target');const xy2=await screen(node('one'));close(xy[0],xy2[0]);close(xy[1],xy2[1]);
 const before=await staticSvg();await dragLayer('one','styled',.50);assert.equal(await staticSvg(),before);
 const action=(i,k)=>layer(i).locator('..').locator('button[data-obj-layer-action="'+k+'"]');
 await action('target','lock').click();assert.equal(await node('target').getAttribute('data-sketch-locked'),'1');await layer('one').click();assert.equal(await node('one').getAttribute('data-sketch-select'),null);assert.ok(await action('one','lock').isDisabled());
 await action('target','lock').click();await action('one','eye').click();assert.equal(await node('one').evaluate(n=>getComputedStyle(n).display),'none');await action('one','eye').click();assert.notEqual(await node('one').evaluate(n=>getComputedStyle(n).display),'none');
 // Imported non-adjacent layers are not silently regrouped over another painting.
 await load();await layer('bg').click();await layer('two').click({modifiers:['Shift']});await act('group');assert.equal(await staticSvg(),orig);
 await layer('path').click();const px=await at('obj-width').inputValue();await numeric('width',Number(px)*2);close(Number(await at('obj-width').inputValue()),Number(px)*2);assert.ok((await node('path').getAttribute('transform')).includes('matrix'));
 // Safe, explicit inherited paint is materialized upon ungroup; opacity compositing refuses with no history entry.
 await clickLauncher(p, 'source');await at('code').fill('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 380"><g id="paint" fill="#835710" stroke="#123456" style="font-size:20px"><path id="sub" d="M10 15L110 25L115 155Z"/><text id="tx" x="80" y="80" style="font-size:70%">Sample</text></g><g id="groupFX" opacity=".5"><path d="M100 100L50 70L150 150Z"/></g></svg>');await at('apply').click();await at('dialog').waitFor({state:'hidden'});
 const fills=[await node('sub').evaluate(n=>getComputedStyle(n).fill),await node('tx').evaluate(n=>getComputedStyle(n).fontSize)];await layer('paint').click();await act('ungroup');assert.equal(await node('paint').count(),0);assert.deepEqual([await node('sub').evaluate(n=>getComputedStyle(n).fill),await node('tx').evaluate(n=>getComputedStyle(n).fontSize)],fills);
 await layer('groupFX').click();const beforeFX=await staticSvg();await act('ungroup');assert.equal(await staticSvg(),beforeFX);assert.match(await at('status').textContent(),/透明度|裁剪/);
 assert.deepEqual(errs,[]);console.log('Pass: object geometry / handles / undo / clone / z-order / grouping / lock+eye / DnD / exact source / integrity.');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exit(1)});
