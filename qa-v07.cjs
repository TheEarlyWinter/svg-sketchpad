const {clickLauncher} = require('./test-ui.cjs');
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
const dir=process.argv[2],remote=process.env.SKETCH_CDP;
(async()=>{
 const browser=remote?await chromium.connectOverCDP(remote):await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=remote?browser.contexts()[0].pages()[0]:await (await browser.newContext({viewport:{width:1390,height:900},acceptDownloads:true})).newPage();
  const errors=[],net=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/i.test(r.url())&&!r.url().startsWith('http://mygo.localhost/'))net.push(r.url())});
  if(remote)await page.reload();else await page.goto(pathToFileURL(path.join(dir,'index.html')).href);
  const l=id=>page.locator('#'+id),stage=page.locator('#stage > svg'),button=name=>page.getByRole('button',{name,exact:true});
  const field=k=>page.locator('[data-template-field="'+k+'"]');
  const download=async(type,file)=>{
   const ev=page.waitForEvent('download',{timeout:15000});await button('导出 '+type).click();
   const result=await ev;const dest=path.join(os.tmpdir(),file);await result.saveAs(dest);return fs.readFileSync(dest);
  };
  const selectTemplate=async id=>{
   const radio=l('template-'+id);
   await radio.focus();await page.keyboard.press('Space');
   if(!await radio.isChecked())await radio.check();
  };
  await page.locator('#layers').getByRole('button',{name:'标题',exact:true}).click();
  const text=page.getByRole('textbox',{name:'文字',exact:true});await text.fill('尚未替换的旧画布');await text.press('Tab');
  await l('templates').click();await l('templates-dialog').waitFor();await selectTemplate('flow');
  const inputs={title:'光响应材料测试流程',step1:'样品预处理',step2:'照光与记录',step3:'撤光后复测',detail1:'记录光照前状态',detail2:'记录响应时间与材料状态',detail3:'记录是否及何时恢复'};
  for(const [k,v] of Object.entries(inputs))await field(k).fill(v);
  await selectTemplate('compare');await field('title').fill('版式切换时保留输入');
  await selectTemplate('flow');assert.equal(await field('title').inputValue(),inputs.title);
  await page.waitForFunction(()=>document.querySelector('#template-preview')?.naturalWidth>0);
  assert.equal(await stage.locator('#标题').textContent(),'尚未替换的旧画布');
  if(await l('template-confirm').isVisible())assert.ok(await l('template-create').isDisabled());
  if(!remote)await page.screenshot({path:path.join(os.tmpdir(),'svg-sketchpad-v07-preview.png')});
  await l('template-close').click();assert.equal(await stage.locator('#标题').textContent(),'尚未替换的旧画布');
  await l('templates').click();await selectTemplate('flow');
  for(const [k,v] of Object.entries(inputs))await field(k).fill(v);
  if(await l('template-confirm').isVisible())await l('template-confirm').check();
  await l('template-create').click();await stage.locator('#flow-step2').waitFor();
  assert.equal(await stage.locator('#flow-title').textContent(),inputs.title);
  assert.equal(await stage.locator('#flow-step2').textContent(),inputs.step2);
  const edges=stage.locator('path[data-sketch-connector="1"]');assert.equal(await edges.count(),2);
  const baseD=await edges.first().getAttribute('d');
  const targetKey=await edges.first().getAttribute('data-sketch-to');
  const target=stage.locator('[data-sketch-node="'+targetKey+'"]');
  const targetId=await target.getAttribute('id');
  assert.ok(targetId);await page.locator('#layers [data-layer-id="'+targetId+'"]').click();
  await page.keyboard.press('ArrowDown');assert.notEqual(await edges.first().getAttribute('d'),baseD);
  await button('撤销').click();assert.equal(await edges.first().getAttribute('d'),baseD);
  const flow=await download('SVG','svg-sketchpad-v07-flow.svg');
  assert.match(flow.toString(),/光响应材料测试流程/);assert.match(flow.toString(),/data-sketch-connector/);
  const png=await download('PNG','svg-sketchpad-v07-flow.png');
  assert.equal(png.readUInt32BE(16),2560);assert.equal(png.readUInt32BE(20),1440);
  await l('templates').click();await selectTemplate('compare');
  const compare={title:'光照条件对照示意',leftTitle:'对照：不照光',rightTitle:'实验：照光',leftDetail:'记录初始状态与基线',rightDetail:'记录状态变化和恢复情况'};
  for(const [k,v] of Object.entries(compare))await field(k).fill(v);
  await page.waitForFunction(()=>document.querySelector('#template-preview')?.naturalWidth>0);
  if(await l('template-confirm').isVisible())await l('template-confirm').check();
  await l('template-create').click();await stage.locator('#compare-rightTitle').waitFor();
  assert.equal(await stage.locator('#compare-rightTitle').textContent(),compare.rightTitle);
  if(!remote)await page.screenshot({path:path.join(os.tmpdir(),'svg-sketchpad-v07.png')});
  const cmp=await download('SVG','svg-sketchpad-v07-compare.svg');assert.match(cmp.toString(),/光照条件对照示意/);
  await page.waitForTimeout(850);await clickLauncher(page, 'drafts');
  assert.ok(await page.locator('#drafts-list .draft-restore').count()>=2);await l('drafts-close').click();
  assert.deepEqual(errors,[]);assert.deepEqual(net,[]);
  console.log('PASS: flow and comparison templates, preview + field retention, dirty-canvas cancel/confirm, editable linked arrows, SVG/PNG exports, local drafts; zero external requests');
 }finally{if(!remote)await browser.close()}
})().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)});

