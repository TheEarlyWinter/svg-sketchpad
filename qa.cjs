const {clickLauncher, openDetails} = require('./test-ui.cjs');
const {chromium}=require('playwright-core');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const dir=process.argv[2];
(async()=>{
 const remote=process.env.SKETCH_CDP;
 const b=remote?await chromium.connectOverCDP(remote):await chromium.launch({channel:'msedge',headless:true});
 try {
 const page=remote?b.contexts()[0].pages()[0]:await b.newPage({viewport:{width:1250,height:780},acceptDownloads:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 if(!remote)await page.goto(pathToFileURL(path.join(dir,'index.html')).href); else await page.reload();
 const heading=page.locator('#stage #标题');await heading.waitFor();assert.equal(await heading.textContent(),'光响应相变示意图');
 await page.getByRole('button',{name:'标题',exact:true}).click();await page.getByRole('textbox',{name:'文字',exact:true}).fill('修改后的论文示意图');await page.getByRole('textbox',{name:'文字',exact:true}).press('Tab');assert.equal(await heading.textContent(),'修改后的论文示意图');
 await openDetails(page, '#ap14-advanced');
 await page.getByLabel('填充颜色',{exact:true}).fill('#b22f66');await page.getByLabel('填充颜色',{exact:true}).press('Tab');assert.equal(await heading.getAttribute('fill'),'#b22f66');
 await page.getByRole('button',{name:'撤销',exact:true}).click();assert.equal(await heading.getAttribute('fill'),'#184d3e');
 await page.getByRole('button',{name:'重做',exact:true}).click();assert.equal(await heading.getAttribute('fill'),'#b22f66');
 await page.getByRole('button',{name:'折叠 转换箭头',exact:true}).click();await page.getByRole('button',{name:'展开 转换箭头',exact:true}).click();await page.getByRole('button',{name:'转换箭头',exact:true}).click();const mouse=page.mouse, arrow=page.locator('#stage #转换箭头'),bb=await arrow.locator('path').boundingBox();
 await mouse.move(bb.x+bb.width/2,bb.y+bb.height/2);await mouse.down();await mouse.move(bb.x+bb.width/2+28,bb.y+bb.height/2+18,{steps:4});await mouse.up();
 assert.match(await arrow.getAttribute('transform'),/^translate/);
 for(const [type,check] of [['SVG',v=>{assert.match(v.toString(),/修改后的论文示意图/);assert.doesNotMatch(v.toString(),/data-sketch-select/)}],['PNG',v=>assert.equal(v.subarray(0,8).toString('hex'),'89504e470d0a1a0a')]]){
  const pending=page.waitForEvent('download',{timeout:15000});await page.getByRole('button',{name:'导出 '+type,exact:true}).click();
  const download=await pending;const target=path.join(os.tmpdir(),'sketchpad-qa.'+type.toLowerCase());await download.saveAs(target);check(fs.readFileSync(target));
 }
 await page.locator('#file').setInputFiles(path.join(dir,'pelican-demo.svg'));await page.locator('#discard-confirm').click();await page.locator('#fidelity-proceed').click();await page.getByText('pelican-demo.svg',{exact:true}).waitFor();assert.ok(await page.locator('#stage path').count()>20);assert.match(await page.locator('#status').textContent(),/^已打开/);
 await clickLauncher(page, 'source');assert.match(await page.locator('#code').inputValue(),/<svg/);await page.locator('#cancel').click();
 if(!remote){await page.screenshot({path:path.join(os.tmpdir(),'svg-sketchpad-preview.png')})}
 assert.deepEqual(errors,[]);console.log('PASS: text, paint, undo/redo, drag, SVG + PNG exports, original pelican import, source panel');
 }finally{if(!remote)await b.close()}
})().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)});




