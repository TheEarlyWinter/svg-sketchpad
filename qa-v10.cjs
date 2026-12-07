const {clickLauncher} = require('./test-ui.cjs');
const {chromium}=require('playwright-core'), a=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), os=require('node:os'), {pathToFileURL}=require('node:url');
(async()=>{
 const remote=process.env.SKETCH_CDP, dir=process.argv[2], restart=process.argv[3]==='restart';
 const browser=remote?await chromium.connectOverCDP(remote):await chromium.launch({channel:'msedge',headless:true});
 try{
 const p=remote?browser.contexts()[0].pages()[0]:await browser.newPage({viewport:{width:1250,height:820},acceptDownloads:true});
 const errors=[], net=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith('http://mygo.localhost/'))net.push(r.url())});
 if(remote)await p.reload();else await p.goto(pathToFileURL(path.join(dir,'index.html')).href);
 const el=id=>p.locator('#'+id), per=id=>el('personal-'+id), stage=p.locator('#stage>svg'), layer=id=>p.locator('#layers [data-layer-id="'+id+'"]');
 const list=()=>per('list').locator('button');
 const heading=()=>stage.locator('#flow-title').textContent();
 const templateTitle='组会流程底稿', original='材料测试流程';
 const settled=()=>p.waitForFunction(()=>document.querySelector('#personal-dialog')?.getAttribute('aria-busy')!=='true');
 const dialog=async()=>{await clickLauncher(p, 'personal-launcher');await settled();};
 const save=async name=>{await per('new').click();await per('name').fill(name);await per('save').click();await settled();};
 const editTitle=async s=>{await layer('flow-title').click();const input=p.getByRole('textbox',{name:'文字',exact:true});await input.fill(s);await input.press('Tab');};
 if(restart){
   await dialog();a.equal(await list().count(),1);a.equal(await list().first().textContent(),templateTitle);
   await per('open').click();await settled();a.equal(await heading(),original);a.deepEqual(errors,[]);
   console.log('PASS: native app process restart restores the saved template');return;
 }
 await el('templates').click();await el('template-flow').focus();await p.keyboard.press('Space');
 for(const [k,v] of Object.entries({title:original,step1:'样品预处理',step2:'照光与记录',step3:'撤光后复测',detail1:'记录初始状态',detail2:'记录照光时间',detail3:'回看状态变化'}))await p.locator('[data-template-field="'+k+'"]').fill(v);
 await el('template-create').click();await layer('flow-title').waitFor();
 await layer('flow-title').click();await el('layer-name').fill('论文标题图层');await el('layer-name-save').click();
 const initial=await heading();
 await dialog();a.equal(await list().count(),0);await save(templateTitle);
 a.equal(await list().count(),1);a.equal(await list().first().textContent(),templateTitle);
 await p.waitForFunction(()=>document.querySelector('#personal-preview').naturalWidth>0);a.equal(await heading(),initial);
 if(!remote)await p.screenshot({path:path.join(os.tmpdir(),'SVG-Sketchpad-v10-templates.png')});
 await save(templateTitle);a.match(await per('error').textContent(),/同名/);a.equal(await list().count(),1);await per('save-cancel').click();
 const download=p.waitForEvent('download');await per('backup').click();const d=await download;
 const file=path.join(os.tmpdir(),'SVG-Sketchpad-v10-template-example.svg');await d.saveAs(file);
 a.equal(d.suggestedFilename(),'组会流程底稿-模板.svg');const exported=fs.readFileSync(file,'utf8');
 a.match(exported,/材料测试流程/);a.match(exported,/论文标题图层/);a.match(exported,/data-sketch-connector/);
 await per('close').click();await editTitle('第一次使用模板前的改动');
 await dialog();a.ok(await per('open').isDisabled());await per('close').click();a.equal(await heading(),'第一次使用模板前的改动');
 await dialog();await per('consent').check();await per('open').click();await settled();a.equal(await heading(),initial);a.match(await el('filename').textContent(),/副本/);
 await editTitle('这是副本，不是模板');await dialog();await per('consent').check();await per('open').click();await settled();
 a.equal(await heading(),initial);a.equal(await layer('flow-title').textContent(),'论文标题图层');
 const edge=stage.locator('#flow-link12'), before=await edge.getAttribute('d');await layer('flow-card2').click();await p.keyboard.press('ArrowDown');a.notEqual(await edge.getAttribute('d'),before);
 await dialog();await save('第二份');a.equal(await list().count(),2);await per('delete').click();await per('delete-cancel').click();a.equal(await list().count(),2);
 await per('delete').click();await per('delete-confirm').click();await settled();a.equal(await list().count(),1);a.equal(await list().first().textContent(),templateTitle);
 await p.evaluate(()=>{const orig=IDBObjectStore.prototype.put;window.restoreSetItem=()=>{IDBObjectStore.prototype.put=orig};IDBObjectStore.prototype.put=function(v,k){if(this.name==='content'&&String(k).startsWith('template:'))throw new DOMException('Space','QuotaExceededError');return orig.apply(this,arguments)}});
 await save('空间不足的模板');a.match(await per('error').textContent(),/空间不足/);a.equal(await list().count(),1);await p.evaluate(()=>window.restoreSetItem());await per('close').click();
 await p.waitForTimeout(850); await p.reload();await dialog();a.equal(await list().count(),1);await per('open').click();await settled();a.equal(await heading(),initial);a.deepEqual(errors,[]);a.deepEqual(net,[]);
 console.log('PASS: persistent personal templates, backup SVG, duplicate and quota guards, dirty cancel/confirm, edits isolated, layer labels and live connectors, delete confirmation, no external requests');
 }finally{if(!remote)await browser.close()}
})().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)});