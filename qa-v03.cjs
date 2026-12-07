const {chromium}=require('playwright-core');
const assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
const dir=process.argv[2], remote=process.env.SKETCH_CDP;
(async()=>{
 const browser=remote?await chromium.connectOverCDP(remote):await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=remote?browser.contexts()[0].pages()[0]:await browser.newPage({viewport:{width:1300,height:820},acceptDownloads:true});
  const errors=[],net=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/i.test(r.url())&&!r.url().startsWith('http://mygo.localhost/'))net.push(r.url())});
  if(remote)await page.reload(); else await page.goto(pathToFileURL(path.join(dir,'index.html')).href);
  const loc=id=>page.locator('#'+id),stage=page.locator('#stage > svg'),button=name=>page.getByRole('button',{name,exact:true});
  await page.getByRole('button',{name:'标题',exact:true}).click();
  await page.getByRole('textbox',{name:'文字',exact:true}).fill('应保留的手动修改');await page.getByRole('textbox',{name:'文字',exact:true}).press('Tab');
  await loc('new-canvas').click();
  await loc('canvas-discard-confirm').waitFor({state:'visible'});
  await loc('canvas-cancel').click();assert.equal(await page.locator('#stage #标题').textContent(),'应保留的手动修改');
  await loc('new-canvas').click();
  await loc('canvas-width').fill('0');await loc('canvas-height').fill('568');await loc('canvas-discard-confirm').check();await loc('canvas-create').click();
  assert.ok(await loc('new-canvas-dialog').evaluate(n=>n.open));
  await loc('canvas-width').fill('1024');await loc('canvas-height').fill('576');await loc('canvas-create').click();
  assert.equal(await stage.getAttribute('viewBox'),'0 0 1024 576');
  assert.equal(await stage.locator('rect,ellipse,line,path,text').count(),0);
  const size=await stage.boundingBox();
  const px=(rx,ry)=>[size.x+size.width*rx,size.y+size.height*ry];
  async function dra(tool,x1,y1,x2,y2){
   await loc('draw-'+tool).click();await page.mouse.move(...px(x1,y1));await page.mouse.down();await page.mouse.move(...px(x2,y2),{steps:6});await page.mouse.up();
  }
  async function txt(x,y,value){
   await loc('draw-text').click();await page.mouse.click(...px(x,y));await loc('draw-text-value').fill(value);await loc('draw-text-apply').click();
  }
  await dra('rect',.12,.36,.35,.61);
  assert.equal(await stage.locator(':scope > rect').count(),1);
  await dra('ellipse',.65,.36,.88,.61);
  assert.equal(await stage.locator(':scope > ellipse,:scope > circle').count(),1);
  await dra('arrow',.39,.485,.61,.485);
  // Arrow may be SVG line+marker, path, or group; it must yield exactly one undo step without affecting the existing nodes.
  const arrowCount=await stage.locator('line,path,polygon').count();assert.ok(arrowCount>=1);
  await button('撤销').click();assert.equal(await stage.locator('line,path,polygon').count(),0);assert.equal(await stage.locator('rect,ellipse,circle').count(),2);
  await button('重做').click();assert.equal(await stage.locator('line,path,polygon').count(),arrowCount);
  await txt(.12,.24,'从空白画布开始');
  await txt(.18,.49,'起点');
  await txt(.71,.49,'终点');
  assert.deepEqual(await stage.locator('text').allTextContents(),['从空白画布开始','起点','终点']);
  await loc('draw-text').click();await page.mouse.click(...px(.51,.8));await loc('draw-text-value').fill('不应保存');await loc('draw-text-cancel').click();assert.equal(await stage.locator('text').count(),3);
  await loc('draw-select').click();
  await page.mouse.click(...px(.742,.476));
  if(await page.getByRole('button',{name:'删除选中对象',exact:true}).count()){
    await page.getByRole('button',{name:'删除选中对象',exact:true}).click();
    assert.equal(await stage.locator('text').count(),2);
    await button('撤销').click();assert.equal(await stage.locator('text').count(),3);
  }
  await page.mouse.click(...px(.95,.85));
  if(!remote)await page.screenshot({path:path.join(os.tmpdir(),'svg-sketchpad-v03.png')});
  for(const type of ['SVG','PNG']){
    const pending=page.waitForEvent('download',{timeout:15000});
    await button('导出 '+type).click();
    const result=await pending;
    const dest=path.join(os.tmpdir(),'svg-sketchpad-v03-from-scratch.'+type.toLowerCase());await result.saveAs(dest);
    const data=fs.readFileSync(dest);
    if(type==='SVG'){assert.match(data.toString(),/从空白画布开始/);assert.doesNotMatch(data.toString(),/data-sketch-select|draw-tools/)}
    else assert.equal(data.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  }
  await loc('file').setInputFiles(path.join(dir,'pelican-demo.svg'));await loc('discard-dialog').waitFor();await loc('discard-cancel').click();assert.equal(await stage.locator('text').count(),3);
  await loc('file').setInputFiles(path.join(dir,'pelican-demo.svg'));await loc('discard-confirm').click();await loc('fidelity-proceed').click();assert.ok(await stage.locator('path').count()>20);
  assert.deepEqual(errors,[]);assert.deepEqual(net,[]);
  console.log('PASS: dirty-document cancel, dimensions, blank canvas, shapes and arrow undo/redo, text and cancel, SVG/PNG export, file replacement safety, zero external requests');
 }finally{if(!remote)await browser.close()}
})().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)});



