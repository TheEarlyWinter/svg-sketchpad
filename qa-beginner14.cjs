const {openDetails}=require('./test-ui.cjs');
/* V1.4 user-path acceptance: default compact menu/newbie starts, stage gestures,
   grouped selection, attached labels and internal-only context actions in Edge. */
'use strict';
const {chromium}=require('playwright-core'),a=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const native=process.env.SKETCH_CDP,b=native?await chromium.connectOverCDP(native):await chromium.launch({channel:'msedge',headless:true});
 try{
  const p=native?b.contexts()[0].pages()[0]:await b.newPage({viewport:{width:1450,height:930},acceptDownloads:true});p.setDefaultTimeout(7000);
  const errors=[],net=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith('http://mygo.localhost/'))net.push(r.url())});
  await p.addInitScript(()=>{try{for(const k of ['advancedPinned','allGroups','dismissWelcome'])localStorage.removeItem('sketch14.'+k)}catch{}});
  if(native)await p.reload();else await p.goto(pathToFileURL(path.join(process.argv[2]||__dirname,'index.html')).href);
  const id=k=>p.locator('#'+k),stage=id('stage'),paper=stage.locator(':scope>svg'),node=k=>paper.locator('[id="'+k+'"]');
  const canonical=()=>p.evaluate(()=>current()),selectedId=()=>p.evaluate(()=>selected?.id||null);
  const eq=async x=>a.equal(await canonical(),x);
  const waitId=x=>p.waitForFunction(y=>selected?.id===y,x);
  const near=(x,y,e=.00001)=>a.ok(Math.abs(x-y)<e,JSON.stringify({x,y,e}));
  async function openAdvanced(){if(!await id('b14-advanced').isVisible())await id('b14-advanced-toggle').click()}
  async function closeAdvanced(){if(await id('b14-advanced').isVisible())await id('b14-advanced-toggle').click()}
  async function userLoad(s){await openAdvanced();await id('source').click();await id('code').fill(s);await id('apply').click();await id('dialog').waitFor({state:'hidden'});await closeAdvanced()}
  async function spot(k,x,y){return node(k).evaluate((n,v)=>{const q=new DOMPoint(v[0],v[1]).matrixTransform(n.getScreenCTM());return [Math.round(q.x),Math.round(q.y)]},[x,y])}
  async function right(k,x,y){await p.mouse.click(...await spot(k,x,y),{button:'right'});await id('b14-context').waitFor()}
  const fixture='<svg xmlns="http://www.w3.org/2000/svg" width="730" height="465" viewBox="0 0 730 465">'
    +'<g id="old"><g id="old-inner"><rect id="old-item" x="62" y="38" width="106" height="56" fill="#f7c57b"/></g></g>'
    +'<g id="native" data-sketch-editor-group="1"><rect id="native-item" x="204" y="37" width="108" height="59" fill="#e49790"/><text x="205" y="30" font-size="13">Group</text></g>'
    +'<rect id="frame" x="383" y="43" width="160" height="77" transform="rotate(17 460 79)" fill="#265b6b"/><use id="mirror" href="#frame" y="224"/>'
    +'<ellipse id="oval" cx="119" cy="183" rx="62" ry="36" fill="#9cbbaf"/>'
    +'<rect id="extra" x="231" y="176" width="115" height="70" fill="#bea1bc"/>'
    +'<rect id="locked" x="570" y="200" width="90" height="56" data-sketch-locked="1" fill="#f7c078"/>'
    +'</svg>';
  // Compact default, deterministic preference, no actions are duplicates or missing.
  a.equal(await id('b14-start').isVisible(),true);a.equal(await id('b14-start').locator('button[data-start]').count(),3);
  for(const k of ['blank','template','open'])a.equal(await id('b14-start-'+k).isVisible(),true);
  for(const k of ['open','save','new-canvas','templates'])a.equal(await id(k).isVisible(),true);
  const advancedIds=['source','art-launcher','drafts','fidelity','personal-launcher','agent','agent-batch','science-batch','agent-structure','photo14-open','flow-text','academic-open'];
  for(const k of advancedIds)if(await id(k).count()){a.equal(await id(k).isVisible(),false,k+' must be compact');a.equal(await id(k).evaluate(n=>!!n.closest('#b14-advanced')),true);}
  await openAdvanced();a.equal(await id('source').isVisible(),true);
  for(const k of advancedIds)if(await id(k).count())a.equal(await id(k).isVisible(),true,k+' should be accessible');
  await id('b14-advanced-pin').click();a.equal(await id('source').isVisible(),true);
  await openAdvanced();await id('b14-advanced-pin').click();a.equal(await id('source').isVisible(),false);
  const initial=await canonical();await id('b14-start-blank').click();await id('new-canvas-dialog').waitFor();await id('canvas-cancel').click();await eq(initial);
  await userLoad(fixture);
  const original=await canonical();
  a.equal(await id('b14-start').isVisible(),false);
  // Scientific imports default to direct picks; native groups click whole. Explicit mode
  // turns imported nested groups on, dblclick drills one level, Escape safely returns.
  await node('old-item').click();await waitId('old-item');
  await node('native-item').click();await waitId('native');
  await node('native-item').dblclick();await waitId('native-item');a.match(await id('b14-crumb').textContent(),/native/);
  await p.keyboard.press('Escape');await waitId('native');a.equal(await id('b14-exit').isVisible(),false);
  await openDetails(p,'#c15-group');await id('b14-group-mode').click();await node('old-item').click();await waitId('old');
  await node('old-item').dblclick();await waitId('old-inner');
  await node('old-item').dblclick();await waitId('old-item');a.match(await id('b14-crumb').textContent(),/old-inner/);
  await id('b14-exit').click();await waitId('old-inner');await p.keyboard.press('Escape');await waitId('old');
  await p.keyboard.down('Alt');await node('old-item').click();await p.keyboard.up('Alt');await waitId('old-item');
  await openDetails(p,'#c15-group');await id('b14-group-mode').click();await eq(original);
  // Real pointer double click on a rotated frame: cancelling leaves bytes exact.
  await node('frame').dblclick();await id('b14-label-dialog').waitFor();await id('b14-label-value').fill('never committed');await id('b14-label-cancel').click();await eq(original);
  await node('frame').dblclick();await id('b14-label-value').fill('Control\n<sample> & A');await id('b14-label-save').click();
  const linked=paper.locator('g[data-sketch-caption-group="1"]:has(>rect[id="frame"])'),text=linked.locator('text[data-sketch-caption="1"]');
  await text.waitFor();a.match(await text.textContent(),/<sample> & A/);a.equal(await text.locator('sample').count(),0);
  a.equal(await text.locator('tspan').count(),2);a.equal(await text.getAttribute('text-anchor'),'middle');
  a.equal(await node('frame').getAttribute('transform'),'rotate(17 460 79)');
  const matrix=()=>linked.evaluate(g=>{const [fr,t]=g.children,a=fr.getScreenCTM(),b=t.getScreenCTM();
    return [[a.a,a.b,a.c,a.d,a.e,a.f],[b.a,b.b,b.c,b.d,b.e,b.f]]});
  let [m1,m2]=await matrix();m1.forEach((v,i)=>near(v,m2[i]));
  const withLabel=await canonical();await p.keyboard.press('Control+z');await eq(original);await p.keyboard.press('Control+y');await eq(withLabel);
  // Resizing the rectangle, not just the wrapper, repositions all its lines.
  await node('frame').click({position:{x:38,y:29}});await id('b14-edit-frame').click();
  const wf=id('obj-width');await wf.fill('190');await wf.press('Enter');
  a.equal(await node('frame').getAttribute('width'),'190');near(Number(await text.getAttribute('x')),478);
  for(const x of await text.locator('tspan').evaluateAll(es=>es.map(e=>e.getAttribute('x'))))near(Number(x),478);
  await stage.focus();await p.keyboard.press('ArrowRight');
  [m1,m2]=await matrix();m1.forEach((v,i)=>near(v,m2[i]));
  // Right click uses installed safe actions, including in-place cloning and ref checks.
  await right('frame',414,65);await id('b14-context-copy').click();const copied=await canonical();
  await stage.focus();await p.keyboard.press('Control+d');
  let groups=paper.locator('g[data-sketch-caption-group="1"]');a.equal(await groups.count(),2);
  const one=await linked.locator(':scope > rect').getAttribute('transform'),clone=groups.locator(':scope > rect[id^="copy-"]');
  a.equal(await clone.getAttribute('transform'),one);a.equal(await clone.getAttribute('x'),await node('frame').getAttribute('x'));
  await p.keyboard.press('Control+z');await eq(copied);
  await right('frame',414,65);await id('b14-context-front').click();
  a.equal(await paper.evaluate(s=>s.lastElementChild.firstElementChild.id),'frame');
  const front=await canonical();await right('frame',414,65);await id('b14-context-delete').click();await eq(front);
  a.match(await id('status').textContent(),/引用/);
  await p.mouse.click(...await spot('locked',600,230),{button:'right'});a.equal(await id('b14-context').isVisible(),false);await eq(front);
  await right('oval',115,190);await id('b14-context-delete').click();a.equal(await node('oval').count(),0);await p.keyboard.press('Control+z');await eq(front);
  await node('oval').dblclick();await id('b14-label-value').fill('Ellipse');await id('b14-label-save').click();
  await id('b14-edit-label').click(); // supported by either the compact fallback or the rich editor
  const dialog=await p.evaluate(()=>document.querySelector('dialog[open],#vp-editor')?.id);a.ok(dialog);
  await p.keyboard.press('Escape');
  // Explicit removal preserves the frame and does not disassemble external refs.
  await id('b14-remove-label').click();a.equal(await node('oval').count(),1);a.equal(await paper.locator('[data-sketch-caption="1"]').count(),1);
  const dirty=await canonical();await id('b14-start-toggle').click();await id('b14-start-blank').click();
  await id('new-canvas-dialog').waitFor();a.equal(await id('canvas-create').isDisabled(),true);
  await id('canvas-cancel').click();await eq(dirty);
  a.deepEqual(errors,[]);a.deepEqual(net,[]);
  console.log('PASS beginner14: new starts, compact/pinned advanced menu, native/imported group drill and Alt, cancel + attached multiline/rotation/resize/delete/undo + Ctrl+D exact location/refs, isolated SVG/no network.');
 }finally{if(!native)await b.close()}
})().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)});
