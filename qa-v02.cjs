const {clickLauncher, openDetails} = require('./test-ui.cjs');
const {chromium}=require('playwright-core');
const path=require('node:path'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
(async()=>{
 const remote=process.env.SKETCH_CDP;
 const b=remote?await chromium.connectOverCDP(remote):await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=remote?b.contexts()[0].pages()[0]:await b.newPage({viewport:{width:1280,height:800}});
  const errors=[], external=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/i.test(r.url())&&!r.url().startsWith('http://mygo.localhost/'))external.push(r.url())});
  if(!remote)await page.goto(pathToFileURL(path.join(process.argv[2],'index.html')).href);
  const fill=page.getByRole('button',{name:'设为紫色填充',exact:true}), heading=page.locator('#stage #标题');
  await fill.waitFor();assert.ok(await fill.isDisabled());
  await page.getByRole('button',{name:'标题',exact:true}).click();
  await fill.focus();await page.keyboard.press('Enter');assert.equal(await heading.getAttribute('fill'),'#7c3aed');
  await page.getByRole('button',{name:'撤销',exact:true}).click();assert.equal(await heading.getAttribute('fill'),'#184d3e');
  assert.ok(await fill.isDisabled());
  
  const btn=(n)=>page.locator('#agent-'+n);
  await page.getByRole('button',{name:'标题',exact:true}).click();
  await clickLauncher(page, 'agent');
  await btn('goal').fill('改标题为「Agent 协作示例」，只改标题颜色。');
  assert.match(await btn('brief').inputValue(),/Agent 协作示例/);
  await btn('example').click();
  const ex=JSON.parse(await btn('patch').inputValue());
  const patch={version:1,ticket:ex.ticket,target:ex.target,set:{text:'Agent 协作示例',fill:'#3631a2'}};
  const invalid={...patch,set:{...patch.set,unknown:'no'}};
  await btn('patch').fill(JSON.stringify(invalid));await btn('preview').click();
  assert.ok(await btn('apply').isDisabled());
  assert.notEqual(await btn('error').textContent(),'');
  assert.equal(await heading.textContent(),'光响应相变示意图');
  await btn('patch').fill(JSON.stringify({...patch,target:'svg/999'}));await btn('preview').click();
  assert.ok(await btn('apply').isDisabled());
  await btn('patch').fill(JSON.stringify(patch));await btn('preview').click();
  assert.match(await btn('diff').textContent(),/Agent 协作示例/);
  assert.equal(await heading.textContent(),'光响应相变示意图');
  if(!remote)await page.screenshot({path:path.join(require('node:os').tmpdir(),'svg-sketchpad-agent-v02.png')});
  await btn('apply').click();assert.equal(await heading.textContent(),'Agent 协作示例');assert.equal(await heading.getAttribute('fill'),'#3631a2');
  if(await page.locator('#agent-dialog').evaluate(n=>n.open))await btn('close').click();
  await page.getByRole('button',{name:'撤销',exact:true}).click();
  assert.equal(await heading.textContent(),'光响应相变示意图');assert.equal(await heading.getAttribute('fill'),'#184d3e');
  await page.getByRole('button',{name:'标题',exact:true}).click();await fill.click();
  await clickLauncher(page, 'agent');
  await btn('patch').fill(JSON.stringify(patch));await btn('preview').click();
  assert.ok(await btn('apply').isDisabled());
  await btn('close').click();
  if(!remote){
    await page.getByRole('button',{name:'标题',exact:true}).click();
    await page.screenshot({path:path.join(require('node:os').tmpdir(),'svg-sketchpad-v02.png')});
  }

  await clickLauncher(page, 'source');
  await page.locator('#code').fill('<svg viewBox="0 0 120 80"><rect id="fields" width="120" height="80" fill="#578e6f"/></svg>');
  await page.locator('#apply').click();
  assert.equal(await page.locator('#stage svg rect').getAttribute('fill'),'#578e6f');
  await page.getByRole('button',{name:'fields',exact:true}).click();
  await openDetails(page, '#ap14-advanced');
  assert.equal(await page.getByLabel('填充颜色',{exact:true}).inputValue(),'#578e6f');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS: novice guide/swatch/undo, Agent round trip and rejections, paste without xmlns, no external requests');
 } finally { if(!remote)await b.close(); }
})().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)});

