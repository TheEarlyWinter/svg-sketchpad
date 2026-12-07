const {clickLauncher,openDetails} = require('./test-ui.cjs');
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
const dir=process.argv[2], remote=process.env.SKETCH_CDP;
(async()=>{
 const browser=remote?await chromium.connectOverCDP(remote):await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=remote?browser.contexts()[0].pages()[0]:await browser.newPage({viewport:{width:1380,height:880},acceptDownloads:true});
  const errors=[],net=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/i.test(r.url())&&!r.url().startsWith('http://mygo.localhost/'))net.push(r.url())});
  if(remote)await page.reload();else await page.goto(pathToFileURL(path.join(dir,'index.html')).href);
  const loc=id=>page.locator('#'+id),stage=page.locator('#stage > svg'),button=name=>page.getByRole('button',{name,exact:true});
  const e=id=>stage.locator('#'+id), layoutLayer=id=>page.locator('#layers').getByRole('button',{name:id,exact:true});
  const src='<svg xmlns="http://www.w3.org/2000/svg" width="900" height="520" viewBox="0 0 900 520"><text x="80" y="75" font-family="sans-serif" font-size="32" font-weight="700" fill="#164637">实验步骤流程图</text><text x="80" y="110" font-family="sans-serif" font-size="15" fill="#536b61">0.4 示例 · 移动节点，连线会跟上</text><g id="预处理"><rect x="80" y="180" width="110" height="90" rx="14" fill="#c7eadf"/><text x="135" y="230" text-anchor="middle" font-size="20" font-family="sans-serif" fill="#164637">预处理</text></g><g id="照光"><rect x="335" y="230" width="130" height="90" rx="14" fill="#efe5c5"/><text x="400" y="280" text-anchor="middle" font-size="20" font-family="sans-serif" fill="#514622">照光</text></g><g id="表征"><rect x="700" y="140" width="120" height="90" rx="14" fill="#e0d9f4"/><text x="760" y="190" text-anchor="middle" font-size="20" font-family="sans-serif" fill="#47366d">表征</text></g></svg>';
  await clickLauncher(page, 'source');await loc('code').fill(src);await loc('apply').click();
  for(const [i,k] of ['预处理','照光','表征'].entries())await layoutLayer(k).click(i?{modifiers:['Shift']}:{});
  assert.match(await loc('layout-count').textContent(),/3/);
  const screen=await stage.boundingBox();
  await openDetails(page,'#c15-layout');await loc('layout-frame').click();
  await page.mouse.move(screen.x+screen.width*.04,screen.y+screen.height*.24);await page.mouse.down();
  await page.mouse.move(screen.x+screen.width*.95,screen.y+screen.height*.67,{steps:5});await page.mouse.up();
  assert.match(await loc('layout-count').textContent(),/3/);
  await loc('align-vcenter').click();
  async function boxes(){return await Promise.all(['预处理','照光','表征'].map(k=>e(k).boundingBox()))}
  const center=a=>a.y+a.height/2;
  let [a,b,c]=await boxes();assert.ok(Math.abs(center(a)-center(b))<.8&&Math.abs(center(b)-center(c))<.8);
  await loc('distribute-h').click();[a,b,c]=await boxes();
  assert.ok(Math.abs((b.x-a.x-a.width)-(c.x-b.x-b.width))<.8);
  await button('撤销').click();let [oa,ob,oc]=await boxes();
  assert.ok(Math.abs((ob.x-oa.x-oa.width)-(oc.x-ob.x-ob.width))>10);
  await button('重做').click();[a,b,c]=await boxes();
  assert.ok(Math.abs((b.x-a.x-a.width)-(c.x-b.x-b.width))<.8);
  const connected=stage.locator('path[data-sketch-connector="1"]');
  async function connect(from,to){await openDetails(page,'#c15-connect');await loc('draw-connect').click();await layoutLayer(from).click();await layoutLayer(to).click()}
  await connect('预处理','照光');await connect('照光','表征');
  assert.equal(await connected.count(),2);
  const paths=()=>connected.evaluateAll(nodes=>nodes.map(n=>n.getAttribute('d')));
  const original=await paths();
  await loc('draw-select').click();
  await layoutLayer('照光').click();
  const centerX=b.x+b.width/2,centerY=b.y+b.height/2;
  await page.mouse.move(centerX,centerY);await page.mouse.down();await page.mouse.move(centerX,centerY-50,{steps:5});await page.mouse.up();
  const moved=await paths();
  assert.notEqual(moved[0],original[0]);assert.notEqual(moved[1],original[1]);
  await button('撤销').click();assert.deepEqual(await paths(),original);
  await button('重做').click();assert.deepEqual(await paths(),moved);
  await layoutLayer('照光').click();await page.getByRole('button',{name:'删除选中对象',exact:true}).click();
  assert.equal(await connected.count(),0);await button('撤销').click();assert.deepEqual(await paths(),moved);
  await loc('draw-select').click();
  if(!remote)await page.screenshot({path:path.join(os.tmpdir(),'svg-sketchpad-v04.png')});
  const pending=page.waitForEvent('download',{timeout:15000});await button('导出 SVG').click();
  const dl=await pending,dest=path.join(os.tmpdir(),'svg-sketchpad-v04-linked.svg');await dl.saveAs(dest);
  const result=fs.readFileSync(dest,'utf8');
  assert.match(result,/data-sketch-connector/);assert.doesNotMatch(result,/data-sketch-select|layout-overlay|connector-tools/);
  await loc('file').setInputFiles(dest);if(await loc('discard-dialog').waitFor({timeout:2000}).then(()=>true,()=>false))await loc('discard-confirm').click();
  await page.getByText('svg-sketchpad-v04-linked.svg',{exact:true}).waitFor();
  assert.equal(await connected.count(),2);const saved=await paths();
  await layoutLayer('照光').click();await page.keyboard.press('ArrowRight');assert.notDeepEqual(await paths(),saved);
  assert.deepEqual(errors,[]);assert.deepEqual(net,[]);
  console.log('PASS: multi-select, center alignment, gap distribution, undo/redo, connector follows movement, incident deletion and undo, SVG reimport preserves connectors, zero external requests');
 }finally{if(!remote)await browser.close()}
})().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)});

