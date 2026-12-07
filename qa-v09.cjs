const {clickLauncher} = require('./test-ui.cjs');
const {chromium}=require('playwright-core'), a=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), os=require('node:os'), {pathToFileURL}=require('node:url');
(async()=>{
 const remote=process.env.SKETCH_CDP, dir=process.argv[2];
 const browser=remote?await chromium.connectOverCDP(remote):await chromium.launch({channel:'msedge',headless:true});
 try{
 const p=remote?browser.contexts()[0].pages()[0]:await browser.newPage({viewport:{width:1250,height:820},acceptDownloads:true});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 if(remote)await p.reload();else await p.goto(pathToFileURL(path.join(dir,'index.html')).href);
 const el=id=>p.locator('#'+id), stage=p.locator('#stage>svg'),layer=id=>p.locator('#layers [data-layer-id="'+id+'"]');
 await el('templates').click();await el('template-flow').focus();await p.keyboard.press('Space');
 const t=k=>p.locator('[data-template-field="'+k+'"]');
 for(const [k,v] of Object.entries({title:'材料流程示意',step1:'样品预处理',step2:'照光与记录',step3:'撤光后复测',detail1:'记录照光前状态',detail2:'记录反应时间',detail3:'检查状态变化'}))await t(k).fill(v);
 await el('template-create').click();
 await layer('flow-card2').waitFor();a.match(await layer('flow-card2').textContent(),/步骤 2：照光与记录/);
 const search=el('layer-search'), name=el('layer-name'), arrow=stage.locator('#flow-link12');
 const group=stage.locator('#flow-card2'), child=stage.locator('#flow-step2');
 await p.getByRole('button',{name:'折叠 步骤 2：照光与记录',exact:true}).click();
 a.equal(await layer('flow-step2').count(),0);
 await search.fill('FLOW-STEP2');a.equal(await layer('flow-step2').count(),1);a.equal(await layer('flow-paper').count(),0);
 await layer('flow-step2').click();a.equal(await child.getAttribute('data-sketch-select'),'');
 await el('layer-clear').click();a.equal(await layer('flow-step2').count(),0);
 await search.fill('完全没有的内容');a.match(await el('layer-matches').textContent(),/没有匹配/);await el('layer-clear').click();
 await layer('flow-card2').click();await name.fill('本组光照步骤');await name.press('Escape');a.equal(await name.inputValue(),'');a.equal(await name.getAttribute('placeholder'),'步骤 2：照光与记录');
 const d=await arrow.getAttribute('d'), target=await arrow.getAttribute('data-sketch-to');
 await name.fill('光照 观察区');await name.press('Enter');
 a.equal(await layer('flow-card2').textContent(),'光照 观察区');a.equal(await child.textContent(),'照光与记录');
 a.equal(await group.getAttribute('data-sketch-node'),target);a.equal(await arrow.getAttribute('d'),d);
 await el('undo').click();a.match(await layer('flow-card2').textContent(),/步骤 2：照光与记录/);
 await el('redo').click();a.equal(await layer('flow-card2').textContent(),'光照 观察区');
 await layer('flow-card2').click();await p.keyboard.press('ArrowDown');a.notEqual(await arrow.getAttribute('d'),d);
 await search.fill('flow-step2');await layer('flow-step2').click();await name.fill('光照标题 & 记录');await el('layer-name-save').click();
 await el('layer-clear').click();await clickLauncher(p, 'agent');a.match(await el('agent-brief').inputValue(),/光照标题 & 记录/);await el('agent-close').click();
 await p.getByRole('button',{name:'折叠 光照 观察区',exact:true}).count()<=0 && await p.getByRole('button',{name:'展开 光照 观察区',exact:true}).click();
 await layer('flow-step2').click();await layer('flow-step3').click({modifiers:['Shift']});await clickLauncher(p, 'agent-batch');
 a.match(await el('batch-brief').inputValue(),/光照标题 & 记录/);await el('batch-close').click();
 await search.fill('光照');a.equal(await layer('flow-paper').count(),0);
 if(!remote)await p.screenshot({path:path.join(os.tmpdir(),'SVG-Sketchpad-v09-layers.png')});
 const pending=p.waitForEvent('download');await el('save').click();const downloaded=await pending;
 const file=path.join(os.tmpdir(),'SVG-Sketchpad-v09-roundtrip.svg');await downloaded.saveAs(file);
 const xml=fs.readFileSync(file,'utf8');a.match(xml,/data-sketch-label="光照标题 &amp; 记录"/);a.match(xml,/id="flow-card2"/);
 await p.waitForTimeout(850);await p.reload();await clickLauncher(p, 'drafts');
 await p.locator('.draft-restore').first().click();
 if(await el('drafts-confirm').isVisible())await el('drafts-confirm').click();
 await layer('flow-card2').waitFor();a.equal(await layer('flow-card2').textContent(),'光照 观察区');
 await el('file').setInputFiles(file);
 if(await el('discard-confirm').isVisible())await el('discard-confirm').click();
 await p.waitForFunction(()=>document.querySelector('#filename').textContent.includes('roundtrip'));
 a.equal(await child.getAttribute('data-sketch-label'),'光照标题 & 记录');a.equal(await arrow.getAttribute('data-sketch-to'),target);
 await layer('flow-card2').click();await name.fill('');await name.press('Enter');a.equal(await layer('flow-card2').textContent(),'步骤 2：照光与记录');
 a.deepEqual(errors,[]);
 console.log('PASS: Chinese template layers, query name/ID through folded groups, rename/cancel/undo/redo, connected endpoints, Agent summaries, local draft restoration and SVG reimport');
 }finally{if(!remote) await browser.close()}
})().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)});



