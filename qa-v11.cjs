const {chromium}=require('playwright-core'), a=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), os=require('node:os'), {pathToFileURL}=require('node:url');
(async()=>{
 const remote=process.env.SKETCH_CDP, dir=process.argv[2], browser=remote?await chromium.connectOverCDP(remote):await chromium.launch({channel:'msedge',headless:true});
 try{
 const p=remote?browser.contexts()[0].pages()[0]:await browser.newPage({viewport:{width:1250,height:820},acceptDownloads:true});p.setDefaultTimeout(7000);
 const errors=[],net=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith('http://mygo.localhost/'))net.push(r.url())});
 if(remote)await p.reload();else await p.goto(pathToFileURL(path.join(dir,'index.html')).href);
 const per=id=>p.locator('#personal-'+id), stage=p.locator('#stage>svg'), layer=id=>p.locator('#layers [data-layer-id="'+id+'"]');
 const contents=()=>stage.evaluate(n=>n.outerHTML), items=()=>per('list').locator('button');
 await layer('标题').click();const text=p.getByRole('textbox',{name:'文字',exact:true});await text.fill('正在编辑的图稿，不可替换');await text.press('Tab');const before=await contents();
 await per('launcher').click();
 const load=async(name,src)=>per('file').setInputFiles({name,mimeType:'image/svg+xml',buffer:Buffer.from(src)});
 await load('不是图.svg','not an svg');await p.waitForFunction(()=>document.querySelector('#personal-error').textContent.length>0);a.equal(await items().count(),0);
 const backed=fs.readFileSync(path.join(dir,'fixtures','personal-template-demo.svg'),'utf8');
 await load('组会备份-模板.svg',backed);
 await p.waitForFunction(()=>document.querySelector('#personal-import-preview').naturalWidth>0);
 a.equal(await per('name').inputValue(),'组会备份');a.equal(await per('import-warning').isVisible(),false);
 a.equal(await contents(),before);
 if(!remote)await p.screenshot({path:path.join(os.tmpdir(),'SVG-Sketchpad-v11-import.png')});
 await per('save').click();a.equal(await items().count(),1);a.equal(await items().first().textContent(),'组会备份');a.equal(await contents(),before);
 await per('rename').click();await per('name').fill('已恢复的组会模板');await per('save').click();
 a.equal(await items().first().textContent(),'已恢复的组会模板');a.equal(await contents(),before);
 const animated='<svg xmlns="http://www.w3.org/2000/svg" width="100" height="80"><circle id="safe-circle" cx="20" cy="20" r="8"><animate attributeName="r" from="8" to="10" dur="3s"/></circle></svg>';
 await load('动画.svg',animated);await per('import-warning').waitFor();
 a.ok(await per('save').isDisabled());a.match(await per('import-info').textContent(),/animate/);
 await per('save-cancel').click();a.equal(await items().count(),1);a.equal(await contents(),before);
 await load('动画.svg',animated);await per('import-warning').waitFor();await per('import-confirm').check();await per('save').click();a.equal(await items().count(),2);
 await per('rename').click();await per('name').fill('已恢复的组会模板');await per('save').click();a.match(await per('error').textContent(),/同名/);await per('save-cancel').click();a.equal(await items().count(),2);
 await per('list').getByRole('button',{name:'动画',exact:true}).click();
 const pending=p.waitForEvent('download');await per('backup').click();const d=await pending;
 const f=path.join(os.tmpdir(),'v11-cleaned.svg');await d.saveAs(f);const xml=fs.readFileSync(f,'utf8');a.match(xml,/safe-circle/);a.doesNotMatch(xml,/<animate/);
 await per('list').getByRole('button',{name:'已恢复的组会模板',exact:true}).click();a.ok(await per('open').isDisabled());await per('consent').check();await per('open').click();
 a.equal(await layer('flow-title').textContent(),'论文标题图层');
 const arrows=stage.locator('path[data-sketch-connector]');a.equal(await arrows.count(),2);
 const geom=await arrows.first().getAttribute('d');await layer('flow-card2').click();await p.keyboard.press('ArrowDown');a.notEqual(await arrows.first().getAttribute('d'),geom);
 await p.reload();await per('launcher').click();a.equal(await items().count(),2);a.deepEqual(errors,[]);a.deepEqual(net,[]);
 console.log('PASS: backup to shelf; preview and no canvas change; invalid SVG; opt-in static copy; rename + duplicate guard; persistence; editable layer names and linked arrows; offline');
 }finally{if(!remote)await browser.close()}
})().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)});

