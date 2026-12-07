const {openDetails}=require('./test-ui.cjs');
const {clickLauncher} = require('./test-ui.cjs');
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
const dir=process.argv[2], remote=process.env.SKETCH_CDP;
(async()=>{
 const browser=remote?await chromium.connectOverCDP(remote):await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=remote?browser.contexts()[0].pages()[0]:await browser.newPage({viewport:{width:1380,height:900},acceptDownloads:true});
  const errors=[],net=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/i.test(r.url())&&!r.url().startsWith('http://mygo.localhost/'))net.push(r.url())});
  if(remote)await page.reload();else await page.goto(pathToFileURL(path.join(dir,'index.html')).href);
  const l=id=>page.locator('#'+id),stage=page.locator('#stage > svg'),button=name=>page.getByRole('button',{name,exact:true});
  const layer=k=>page.locator('#layers').getByRole('button',{name:k,exact:true}),node=k=>stage.locator('#'+k);
  const src='<svg xmlns="http://www.w3.org/2000/svg" width="900" height="520" viewBox="0 0 900 520"><text id="总标题" x="72" y="80" font-family="sans-serif" font-size="34" font-weight="700" fill="#164637">实验步骤流程图</text><rect id="预处理" x="80" y="180" width="150" height="90" rx="14" fill="#c7eadf"/><rect id="照光" x="365" y="180" width="150" height="90" rx="14" fill="#efe5c5"/><rect id="表征" x="655" y="180" width="150" height="90" rx="14" fill="#e0d9f4"/><text id="标题甲" x="155" y="235" text-anchor="middle" font-family="sans-serif" font-size="22" fill="#164637">预处理</text><text id="标题乙" x="440" y="235" text-anchor="middle" font-family="sans-serif" font-size="22" fill="#514622">照光</text><text id="标题丙" x="730" y="235" text-anchor="middle" font-family="sans-serif" font-size="22" fill="#47366d">表征</text><circle id="图例" cx="88" cy="390" r="13" fill="#a25535"/></svg>';
  await clickLauncher(page, 'source');await l('code').fill(src);await l('apply').click();
  await openDetails(page,'#c15-connect');await l('draw-connect').click();await layer('预处理').click();await layer('照光').click();
  await openDetails(page,'#c15-connect');await l('draw-connect').click();await layer('照光').click();await layer('表征').click();
  const arrow=()=>stage.locator('path[data-sketch-connector="1"]').evaluateAll(n=>n.map(x=>{const c=x.cloneNode(true);c.removeAttribute('data-sketch-select');return c.outerHTML}));
  const beforeArrows=await arrow();assert.equal(beforeArrows.length,2);
  const beforeOther=await node('图例').evaluate(n=>n.outerHTML);
  const beforeTitle=await node('总标题').evaluate(n=>n.outerHTML);
  const initial=['#c7eadf','#efe5c5','#e0d9f4'];
  const fills=()=>Promise.all(['预处理','照光','表征'].map(k=>node(k).getAttribute('fill')));
  async function choose(){for(const [i,k] of ['预处理','照光','表征','标题丙'].entries())await layer(k).click(i?{modifiers:['Shift']}:{})}
  await choose();
  await clickLauncher(page, 'agent-batch');
  await l('batch-goal').fill('三个框都换浅蓝，第三个标签改成「性能表征」；原位置和连线不动。');
  const brief=await l('batch-brief').inputValue();assert.doesNotMatch(brief,/<svg|#a25535/);
  await l('batch-example').click();const ex=JSON.parse(await l('batch-patch').inputValue());
  await l('batch-close').click();
  for(const [i,k] of ['标题丙','表征','照光','预处理'].entries())await layer(k).click(i?{modifiers:['Shift']}:{});
  await clickLauncher(page, 'agent-batch');await l('batch-example').click();
  assert.equal(JSON.parse(await l('batch-patch').inputValue()).ticket,ex.ticket);
  const request={version:2,ticket:ex.ticket,changes:[
   {target:'t1',set:{fill:'#c8e7fa'}},
   {target:'t2',set:{fill:'#c8e7fa', 'stroke-width':4}},
   {target:'t3',set:{fill:'#c8e7fa'}},
   {target:'t4',set:{text:'性能表征'}}
  ]};
  await l('batch-patch').fill(JSON.stringify({...request,changes:[{target:'t9',set:{fill:'#123456'}}]}));await l('batch-preview').click();
  assert.ok(await l('batch-apply').isDisabled());assert.notEqual((await l('batch-error').textContent()).trim(),'');assert.deepEqual(await fills(),initial);
  await l('batch-patch').fill(JSON.stringify({...request,changes:[{target:'t1',set:{move:[1,0]}}]}));await l('batch-preview').click();assert.ok(await l('batch-apply').isDisabled());
  await l('batch-patch').fill(String.fromCharCode(96,96,96)+'json\n'+JSON.stringify(request)+'\n'+String.fromCharCode(96,96,96));await l('batch-preview').click();assert.deepEqual(await fills(),initial);
  await l('batch-patch').fill(JSON.stringify(request)+' ');assert.ok(await l('batch-apply').isDisabled());await l('batch-preview').click();
  const cb=k=>page.locator('input[type=checkbox][data-batch-key="'+k+'"]');
  await cb('t2:stroke-width').uncheck();
  assert.equal(await node('标题丙').textContent(),'表征');
  if(!remote)await page.screenshot({path:path.join(os.tmpdir(),'svg-sketchpad-v05-review.png')});
  await l('batch-apply').click();
  assert.deepEqual(await fills(),['#c8e7fa','#c8e7fa','#c8e7fa']);
  assert.equal(await node('照光').getAttribute('stroke-width'),null);
  assert.equal(await node('标题丙').textContent(),'性能表征');
  assert.deepEqual(await arrow(),beforeArrows);
  assert.equal(await node('图例').evaluate(n=>n.outerHTML),beforeOther);
  assert.equal(await node('总标题').evaluate(n=>n.outerHTML),beforeTitle);
  if(await l('agent-batch-dialog').evaluate(n=>n.open))await l('batch-close').click();
  if(!remote)await page.screenshot({path:path.join(os.tmpdir(),'svg-sketchpad-v05.png')});
  const pending=page.waitForEvent('download',{timeout:15000});await button('导出 SVG').click();
  const d=await pending;const p=path.join(os.tmpdir(),'svg-sketchpad-v05-batch.svg');await d.saveAs(p);assert.match(fs.readFileSync(p,'utf8'),/性能表征/);
  await button('撤销').click();assert.deepEqual(await fills(),initial);assert.equal(await node('标题丙').textContent(),'表征');assert.deepEqual(await arrow(),beforeArrows);
  await choose();await clickLauncher(page, 'agent-batch');await l('batch-patch').fill(JSON.stringify(request));await l('batch-preview').click();assert.ok(await l('batch-apply').isDisabled());
  await l('batch-close').click();assert.deepEqual(await fills(),initial);
  assert.deepEqual(errors,[]);assert.deepEqual(net,[]);
  console.log('PASS: multi-target brief, off-selection and move rejection, preview no mutation, per-field opt-out, one-step undo, no unselected changes, stale ticket rejection and SVG export, zero external requests');
 }finally{if(!remote)await browser.close()}
})().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)});

