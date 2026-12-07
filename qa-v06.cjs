const {clickLauncher} = require('./test-ui.cjs');
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
const dir=process.argv[2],remote=process.env.SKETCH_CDP;
(async()=>{
 const browser=remote?await chromium.connectOverCDP(remote):await chromium.launch({channel:'msedge',headless:true});
 try{
  let page=remote?browser.contexts()[0].pages()[0]:await (await browser.newContext({viewport:{width:1350,height:880},acceptDownloads:true})).newPage();
  let errors=[],net=[];const bind=()=>{page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/i.test(r.url())&&!r.url().startsWith('http://mygo.localhost/'))net.push(r.url())})};bind();
  const home=pathToFileURL(path.join(dir,'index.html')).href;
  if(remote)await page.reload();else await page.goto(home);
  const l=id=>page.locator('#'+id), stage=()=>page.locator('#stage > svg'), button=name=>page.getByRole('button',{name,exact:true});
  const paste=async src=>{await clickLauncher(page, 'source');await l('code').fill(src);await l('apply').click()};
  const svg=' <svg xmlns="http://www.w3.org/2000/svg" width="180" height="100" viewBox="0 0 100 100"><defs><linearGradient id="g"><stop stop-color="#336688"/><stop offset="1" stop-color="#77aa99"/></linearGradient><marker id="m" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><polygon points="0,0 9,5 0,10" fill="#336688"/></marker></defs><rect x="0" y="0" width="100" height="100" fill="url(#g)"/><text id="标题" x="10" y="25" font-size="15" fill="#fff" font-family="sans-serif">中文示意图</text><path d="M10 60H85" stroke="#fff" fill="none" marker-end="url(#m)"/></svg>';
  await paste(svg); assert.equal(await l('fidelity-dialog').evaluate(d=>d.open),false);
  assert.equal(await stage().locator('linearGradient').count(),1);
  assert.equal(await stage().locator('[marker-end]').getAttribute('marker-end'),'url(#m)');
  const dl0=page.waitForEvent('download',{timeout:15000});await button('导出 PNG').click();
  const pngfile=path.join(os.tmpdir(),'svg-sketchpad-v06-fidelity.png');await(await dl0).saveAs(pngfile);
  const png=fs.readFileSync(pngfile);assert.equal(png.readUInt32BE(16),360);assert.equal(png.readUInt32BE(20),200);
  const sample=await page.evaluate(async base64=>{
   const i=new Image();i.src='data:image/png;base64,'+base64;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);
   return [[10,100],[180,100],[350,100],[90,150],[270,150]].map(([px,py])=>Array.from(x.getImageData(px,py,1,1).data));
  },png.toString('base64'));
  assert.equal(sample[0][3],0);assert.equal(sample[2][3],0);assert.equal(sample[1][3],255);assert.notDeepEqual(sample[3],sample[4]);
  await page.getByRole('button',{name:'标题',exact:true}).click();
  await page.getByRole('textbox',{name:'文字',exact:true}).fill('已保存在这台电脑');await page.getByRole('textbox',{name:'文字',exact:true}).press('Tab');
  await page.waitForTimeout(1000);
  if(remote)await page.reload();else{const ctx=page.context();const newPage=await ctx.newPage();await page.close();page=newPage;bind();await page.goto(home);}
  assert.notEqual(await stage().locator('#标题').textContent(),'已保存在这台电脑');
  if(!await l('drafts-dialog').evaluate(d=>d.open))await clickLauncher(page, 'drafts');
  const restore=page.locator('#drafts-list .draft-restore').first();await restore.click();
  if(await l('drafts-confirm').isVisible()&&await l('drafts-confirm').isEnabled())await l('drafts-confirm').click();
  await page.waitForFunction(()=>document.querySelector('#stage svg #标题')?.textContent==='已保存在这台电脑');
  const before=await stage().locator('#标题').textContent();assert.equal(before,'已保存在这台电脑');
  const lossy='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 80"><style>.x{fill:green}</style><rect class="x" width="80" height="50" style="fill:#ffc777; outline: 2px solid red;"><animate attributeName="x" from="0" to="10" dur="2s"/></rect><text id="newText" x="1" y="15">兼容测试</text></svg>';
  await paste(lossy);await l('fidelity-dialog').waitFor();
  assert.equal(await stage().locator('#标题').textContent(),before);
  await l('fidelity-cancel').click();assert.equal(await stage().locator('#标题').textContent(),before);
  assert.ok(await l('dialog').evaluate(d=>d.open));await l('apply').click();
  if(!remote)await page.screenshot({path:path.join(os.tmpdir(),'svg-sketchpad-v06.png')});
  await l('fidelity-proceed').click();assert.equal(await stage().locator('#newText').textContent(),'兼容测试');
  assert.equal(await stage().locator('style,animate').count(),0);
  await clickLauncher(page, 'fidelity');assert.match(await l('fidelity-list').textContent(),/style|样式/);await page.keyboard.press('Escape');
  assert.deepEqual(errors,[]);assert.deepEqual(net,[]);
  console.log('PASS: native viewport aspect & alpha pixels, gradient and arrow markers, local draft after close/reopen, lossy import cancel/confirm, persisted fidelity report, zero external requests');
 }finally{if(!remote)await browser.close()}
})().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)});


