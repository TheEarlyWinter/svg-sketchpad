const {clickLauncher} = require('./test-ui.cjs');
// Browser integration: actual cursor-anchored zoom, pan, drag and edit gestures, no server or network.
const {chromium}=require('playwright-core'),a=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const remote=process.env.SKETCH_CDP,b=remote?await chromium.connectOverCDP(remote):await chromium.launch({channel:'msedge',headless:true});
 try{
 const p=remote?b.contexts()[0].pages()[0]:await b.newPage({viewport:{width:1430,height:910}});
 p.setDefaultTimeout(6500); const errors=[],network=[];p.on('pageerror',e=>errors.push(String(e)));p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith('http://mygo.localhost/'))network.push(r.url())});
 if(remote)await p.reload();else await p.goto(pathToFileURL(path.join(process.argv[2]||__dirname,'index.html')).href);
 const id=k=>p.locator('#'+k),shape=k=>p.locator('#stage>svg #'+k),bbox=k=>shape(k).boundingBox();
 const near=(x,y,e=.75)=>a.ok(Math.abs(x-y)<e,JSON.stringify({x,y,e}));
 const src='<svg xmlns="http://www.w3.org/2000/svg" width="490" height="265" viewBox="0 0 490 265"><rect id="one" x="35" y="18" width="61" height="38" fill="teal"/><rect id="other" x="198" y="117" width="78" height="38" fill="orange"/><rect id="guide-target" x="403" y="180" width="29" height="20" fill="navy"/><text id="plain" x="30" y="209" font-size="24"><title>name</title>Plain</text><text id="mixed" x="239" y="225" font-size="23"><tspan id="first" fill="navy">H</tspan><tspan id="sub" baseline-shift="sub" font-size="13">2</tspan><tspan id="last">O</tspan></text><text id="lines" x="330" y="110" font-size="16"><tspan x="330" y="110">upper</tspan><tspan x="330" dy="1.4em">lower</tspan></text></svg>';
 await clickLauncher(p, 'source');await id('code').fill(src);await id('apply').click();await id('dialog').waitFor({state:'hidden'}); await id('vp-in').waitFor();
 const snapshot=()=>p.locator('#stage > svg').evaluate(x=>{const copy=x.cloneNode(true);copy.querySelectorAll('[data-sketch-select]').forEach(n=>n.removeAttribute('data-sketch-select'));return copy.outerHTML});
 const original=await snapshot(); let r=await bbox('one'),mx=Math.round(r.x+r.width*.4),my=Math.round(r.y+r.height*.48);
 const unitAt=()=>p.locator('#stage > svg').evaluate((s,[x,y])=>{const p=new DOMPoint(x,y).matrixTransform(s.getScreenCTM().inverse());return[p.x,p.y]},[mx,my]);
 const unit=await unitAt();await p.mouse.move(mx,my);await p.mouse.wheel(0,-165);await p.waitForFunction(()=>document.getElementById('vp-level').value!=='100%');
 const after=await unitAt();near(unit[0],after[0],.06);near(unit[1],after[1],.06);a.ok((await bbox('one')).width>r.width*1.3);
 await p.keyboard.press('Control+0');await id('stage').focus();r=await bbox('one');near(r.x,mx-r.width*.4);
 await p.keyboard.down('Space');await p.mouse.move(mx,my);await p.mouse.down();await p.mouse.move(mx+53,my+21,{steps:4});await p.mouse.up();await p.keyboard.up('Space');
 let moved=await bbox('one');near(moved.x,r.x+53);near(moved.y,r.y+21);a.equal(await snapshot(),original);
 await p.keyboard.press('Control+=');a.equal(await id('vp-level').textContent(),'125%');await id('vp-fit').click();a.equal(await id('vp-level').textContent(),'100%');
 // Toggle magnet, release 3 CSS pixels short of the other rectangle, check the guide AND final SVG geometry.
 await id('vp-guides').click();let source=await bbox('one'),target=await bbox('other');let x=source.x+source.width/2,y=source.y+source.height/2,dx=target.x-source.x;
 await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+dx-3,y,{steps:9});a.equal(await p.locator('.vp-guide-x').isVisible(),true);
 const guide=await p.locator('.vp-guide-x').boundingBox();await p.mouse.up();const snapped=await bbox('one');if(!remote)near(snapped.x,target.x,1.1);near(Math.min(...[snapped.x,snapped.x+snapped.width/2,snapped.x+snapped.width].map(x=>Math.abs(x-guide.x))),0,1.1);a.equal(await p.locator('.vp-guides-overlay').isVisible(),false);await p.keyboard.press('Control+z');
 a.equal(await snapshot(),original);
 source=await bbox('one');x=source.x+source.width/2;y=source.y+source.height/2;await p.keyboard.down('Alt');await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+dx-3,y,{steps:6});await p.mouse.up();await p.keyboard.up('Alt');
 near((await bbox('one')).x,target.x-3);await p.keyboard.press('Control+z');
 // A multi-select drag snaps its collective outer boundary, preserving spacing.
 await shape('one').click();await shape('other').click({modifiers:['Shift']});a.equal(await id('layout-tools').getAttribute('data-count'),'2');
 source=await bbox('one');target=await bbox('other');x=source.x+source.width/2;y=source.y+source.height/2;
 const dest=await bbox('guide-target'),groupDx=dest.x-target.x-target.width;
 await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+groupDx-1,y,{steps:6});await p.mouse.up();
 near((await bbox('one')).x,source.x+groupDx);near((await bbox('other')).x,target.x+groupDx);
 await p.keyboard.press('Control+z');a.equal(await snapshot(),original);await id('vp-guides').click();
 // True dblclick (the legacy editor captures pointers on stage); create two lines, preserve title, undo/redo.
 await shape('plain').dblclick();await id('vp-edit-text').fill('Water\nControl');await id('vp-edit-text').press('Control+Enter');a.equal(await shape('plain').locator('tspan').count(),2);a.equal(await shape('plain').locator('title').textContent(),'name');
 a.equal(await shape('plain').locator('tspan').nth(1).getAttribute('dy'),'1.2em');await p.keyboard.press('Control+z');a.equal(await snapshot(),original);await p.keyboard.press('Control+y');
 await shape('lines').locator('tspan').first().dblclick();await id('vp-edit-text').fill('row1\nrow2');await id('vp-edit-apply').click();a.equal(await shape('lines').locator('tspan').nth(1).getAttribute('dy'),'1.4em');
 await shape('sub').dblclick();const runs=id('vp-editor').locator('input');a.equal(await runs.count(),3);a.equal(await runs.nth(1).evaluate(n=>n===document.activeElement),true);
 await runs.nth(1).fill('3');await id('vp-edit-apply').click();a.equal(await shape('sub').textContent(),'3');a.equal(await shape('sub').getAttribute('baseline-shift'),'sub');a.equal(await shape('first').getAttribute('fill'),'navy');
 await shape('sub').dblclick();await runs.nth(1).fill('4');await runs.nth(1).press('Escape');a.equal(await shape('sub').textContent(),'3');
 await clickLauncher(p, 'source');a.doesNotMatch(await id('code').inputValue(),/vp-(?:editor|guide|level|tx|scale)|--vp/);await id('dialog').evaluate(d=>d.close());
 a.deepEqual(errors,[]);a.deepEqual(network,[]);console.log('PASS viewport: pointer anchor, keyboard/fit, space-pan, camera leaves export/undo untouched, drag guides + Alt bypass + undo, plain/positioned multiline, rich subscript edit + cancel, no network.');
 } finally{if(!remote)await b.close()}
})().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)});
