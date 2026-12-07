const {openDetails}=require('./test-ui.cjs');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright-core');
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const ctx=await browser.newContext({viewport:{width:1550,height:1000},acceptDownloads:true}),p=await ctx.newPage(),errors=[],net=[];
    p.setDefaultTimeout(7000);p.on('pageerror',e=>errors.push(e.message));p.on('request',e=>{if(/^https?:/.test(e.url()))net.push(e.url());});
    await p.goto(pathToFileURL(path.resolve(process.argv[2]||'.','index.html')).href);
    const L=k=>p.locator('#'+k),stage=p.locator('#stage > svg'),layer=k=>p.locator('#layers').getByRole('button',{name:k,exact:true}).first(),content=()=>p.evaluate(()=>current());
    const src='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 460" width="760" height="460"><rect id="bg" width="760" height="460" fill="#fafcf7" data-sketch-locked="1"/><rect id="A" x="62" y="208" width="100" height="49" fill="#b9dbd0"/><rect id="B" x="440" y="109" width="107" height="54" fill="#ecc695"/><rect id="C" x="530" y="243" width="132" height="57" fill="#decee5"/><rect id="D" x="478" y="353" width="101" height="42" fill="#c9dfed"/></svg>';
    await p.evaluate(svg=>install(svg,'科研图元 QA.svg'),src);
    if(await L('vp-fit').isVisible())await L('vp-fit').click();
    const before=await content();
    const view=async pair=>p.evaluate(([x,y])=>{const xy=new DOMPoint(x,y).matrixTransform(root.getScreenCTM());return [xy.x,xy.y];},pair);
    async function drag(a,b,shift=false){const x=await view(a),y=await view(b);if(shift)await p.keyboard.down('Shift');await p.mouse.move(...x);await p.mouse.down();await p.mouse.move(...y,{steps:6});await p.mouse.up();if(shift)await p.keyboard.up('Shift');}
    const point=async xy=>p.mouse.click(...await view(xy));
    const g=k=>stage.locator('[data-sketch-geometry="'+k+'"]');
    await L('sgeo-tools').locator('summary').click();
    await L('sgeo-diamond').click();await drag([170,78],[250,142],true);
    assert.equal(await g('diamond').count(),1);
    const diamond=await g('diamond').evaluate(n=>Array.from({length:n.points.numberOfItems},(_,i)=>[n.points.getItem(i).x,n.points.getItem(i).y]));
    assert.equal(diamond.length,4);assert.ok(Math.abs(diamond[1][0]-diamond[3][0]-diamond[2][1]+diamond[0][1])<.01);
    await L('undo').click();assert.equal(await content(),before);await L('redo').click();assert.equal(await g('diamond').count(),1);
    await L('sgeo-block').click();await L('sgeo-center').click();assert.equal(await g('block').locator('polygon').count(),3);
    const isoColors=await g('block').locator('polygon').evaluateAll(poly=>new Set(poly.map(n=>n.getAttribute('fill'))).size);assert.equal(isoColors,3);
    await L('sgeo-polygon').click();await point([197,165]);await point([239,135]);await point([282,172]);await point([241,197]);await L('sgeo-finish').click();assert.equal(await g('polygon').evaluate(n=>n.points.numberOfItems),4);
    await L('sgeo-polyline').click();await point([209,302]);await point([250,265]);await point([298,290]);await p.keyboard.press('Backspace');await point([298,312]);await p.keyboard.press('Enter');
    assert.equal(await g('polyline').evaluate(n=>n.points.numberOfItems),3);
    await L('sgeo-bezier').click();await point([178,357]);await point([243,291]);await point([281,431]);await point([345,357]);assert.match(await g('bezier').getAttribute('d'),/\sC[-\d]/);
    await L('sgeo-wave').click();await drag([158,89],[305,100]);
    assert.equal(await g('wave').locator('text').textContent(),'hν');
    assert.equal((await g('wave').locator('path').first().getAttribute('d')).split(' C').length>3,true);
    assert.match(await g('wave').locator('path').last().getAttribute('d'),/Z$/);
    await L('sgeo-leader').click();await drag([603,315],[577,373]);await L('sgeo-label-input').fill('玻璃基底 α');
    await L('sgeo-label-ok').click();assert.equal(await g('leader').locator('text').textContent(),'玻璃基底 α');
    assert.match(await g('leader').locator('path').first().getAttribute('d'),/ L.* L/);
    const afterLeader=await content();await L('sgeo-edit-label').fill('液滴边缘 25 °C');await L('sgeo-save-label').click();
    assert.equal(await g('leader').locator('text').textContent(),'液滴边缘 25 °C');await L('undo').click();assert.equal(await content(),afterLeader);
    await L('sgeo-leader').click();await drag([162,220],[335,198]);await L('sgeo-label-cancel').click();assert.equal(await content(),afterLeader);
    await L('sgeo-polygon').click();await point([200,200]);await p.keyboard.press('Escape');assert.equal(await content(),afterLeader);
    assert.equal(await p.locator('svg.sgeo-preview').count(),0);
    await openDetails(p,'#c15-connect');await L('draw-orthogonal').click();await layer('A').click();await layer('B').click();
    const lines=stage.locator(':scope > path[data-sketch-connector="1"]'),ortho=lines.first();
    assert.equal(await lines.count(),1);assert.equal(await ortho.getAttribute('data-sketch-route'),'orthogonal');
    const dNums=d=>d.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi).map(Number);
    const points=d=>{const a=dNums(d);return Array.from({length:a.length/2},(_,i)=>[a[i*2],a[i*2+1]]);};
    const isOrtho=d=>points(d).slice(1).every((q,i)=>{const a=points(d)[i];return Math.abs(q[0]-a[0])<.002||Math.abs(q[1]-a[1])<.002;});
    assert.ok(isOrtho(await ortho.getAttribute('d')));
    const baseline=await content();
    await L('draw-branch').click();await layer('A').click();await layer('D').click();assert.equal(await L('finish-branch').isDisabled(),true);await p.keyboard.press('Escape');
    assert.equal(await content(),baseline);
    await L('draw-branch').click();await point([114,221]);await point([510,143]);await point([611,263]);await point([514,377]);
    await layer('D').click();await layer('D').click();assert.equal(await L('finish-branch').isEnabled(),true);
    assert.equal(await p.locator('.cnx-target-outline:not([hidden])').count(),3);await p.keyboard.press('Enter');
    assert.equal(await p.locator('.cnx-target-outline').count(),0);
    const group=stage.locator('g[data-sketch-branch="1"]'),stem=group.locator('path[data-sketch-branch-stem="1"]'),branches=group.locator('path[data-sketch-connector="1"]');
    assert.equal(await group.count(),1);assert.equal(await stem.count(),1);assert.equal(await branches.count(),3);
    async function checkBranch(){
      const s=await stem.getAttribute('d'),ds=await branches.evaluateAll(l=>l.map(n=>n.getAttribute('d')));
      assert.equal(points(s).length,2);assert.ok(isOrtho(s));const hub=points(s).at(-1);
      for(const d of ds){assert.ok(isOrtho(d));const x=points(d)[0];assert.ok(x.every((v,i)=>Math.abs(v-hub[i])<.002),'one shared junction');}
      return {s,ds};
    }
    const initial=await checkBranch(),first=await content();
    if(await p.evaluate(()=>/sketchIsBranchStem/.test(removeSelected.toString()))){await layer('共用主干').click();await p.keyboard.press('Delete');assert.equal(await content(),first);}
    // Real SVG export persists a single trunk and all attached legs.
    const next=p.waitForEvent('download');await L('save').click();const dw=await next;
    const saved=fs.readFileSync(await dw.path(),'utf8');assert.match(saved,/data-sketch-branch-stem="1"/);
    assert.doesNotMatch(saved,/sgeo-preview|finish-branch|data-sketch-select/);
    await layer('C').click();await p.keyboard.press('Shift+ArrowDown');const moved=await checkBranch();
    assert.notEqual(moved.ds[1],initial.ds[1]);assert.equal(moved.ds[0],initial.ds[0]);
    await L('undo').click();assert.equal(await content(),first);
    await layer('A').click();await p.keyboard.press('Shift+ArrowRight');const sourceMoved=await checkBranch();
    assert.notEqual(sourceMoved.s,initial.s);assert.notEqual(sourceMoved.ds[0],initial.ds[0]);
    await L('undo').click();assert.equal(await content(),first);
    await layer('C').click();await p.keyboard.press('Delete');assert.equal(await branches.count(),2);await checkBranch();
    await L('undo').click();assert.equal(await content(),first);
    await layer('A').click();await p.keyboard.press('Delete');assert.equal(await group.count(),0);assert.equal(await lines.count(),0);
    await L('undo').click();assert.equal(await content(),first);
    await p.evaluate(v=>install(v,'重开.svg'),saved);assert.equal(await branches.count(),3);assert.equal(await g('leader').count(),1);assert.deepEqual(await checkBranch(),initial);
    assert.deepEqual(errors,[]);assert.deepEqual(net,[]);console.log('PASS v1.4 scientific geometry: all seven shapes, pointer/power drawing/cancel/undo, annotations, orthogonal route, one shared spine to three moving targets, cascade/undo, native SVG export and reopen, zero remote network requests.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});