const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const p=await browser.newPage({viewport:{width:1366,height:768}});
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto(pathToFileURL(path.join(path.resolve(process.argv[2]||'.'),'index.html')).href);
  const cap=p.locator('#board > .c15-toolbar');
  assert.equal(await cap.locator(':scope > div').count(),2);
  const box=await cap.boundingBox();assert.ok(box.height<75,JSON.stringify(box));
  for(const id of ['#c15-connect','#c15-layout','#sgeo-tools'])assert.equal(await p.locator(id).getAttribute('open'),null);
  await p.locator('#c15-connect summary').click();
  assert.ok(await p.locator('#draw-connect').isVisible());
  assert.ok((await cap.boundingBox()).height<75,'open menus must not reflow canvas');
  await p.locator('#c15-layout summary').click();
  assert.ok(await p.locator('#layout-frame').isVisible());assert.equal(await p.locator('#draw-connect').isVisible(),false);
  const dismiss=p.locator('#b14-start-dismiss');
  if(await dismiss.isVisible())await dismiss.click();
  const guide=p.locator('#beginnerTools > details').first();
  assert.equal(await guide.getAttribute('open'),null);
  await guide.locator('summary').click();
  await p.waitForFunction(()=>localStorage.getItem('sketch15.beginnerGuideOpen')==='1');
  await p.reload();
  assert.notEqual(await guide.getAttribute('open'),null);
  await guide.locator('summary').click();await p.waitForFunction(()=>localStorage.getItem('sketch15.beginnerGuideOpen')==='0');
  await p.reload();assert.equal(await guide.getAttribute('open'),null);
  assert.deepEqual(errs,[]);
  console.log('PASS: compact 1366x768 canvas, no popup reflow, accessible menus, persisted help state');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});