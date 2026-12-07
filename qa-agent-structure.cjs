/* Headless Edge, or SKETCH_CDP for a designated native WebView test window.
   Run: node qa-agent-structure.cjs <folder containing generated index.html> */
'use strict';
const {clickLauncher} = require('./test-ui.cjs');
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs/promises'),{pathToFileURL}=require('node:url');
const dir=path.resolve(process.argv[2]||__dirname),remote=process.env.SKETCH_CDP;
const sample='<svg xmlns="http://www.w3.org/2000/svg" width="480" height="250" viewBox="0 0 480 250"><rect id="source" x="15" y="55" width="80" height="70" fill="#dfdfdf"/><g id="protected"><rect id="locked" data-sketch-locked="1" width="12" height="12"/></g><circle cx="190" cy="125" r="8"/><g id="labels"><text x="15" y="210">试验材料</text></g></svg>';
const schema='svg-sketch/structure-v1';
(async()=>{
 const browser=remote?await chromium.connectOverCDP(remote):await chromium.launch({channel:'msedge',headless:true});
 const p=remote?browser.contexts()[0].pages()[0]:await browser.newPage({viewport:{width:1250,height:900},acceptDownloads:true});
 p.setDefaultTimeout(8000);const errors=[],net=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/i.test(r.url())&&!r.url().startsWith('http://mygo.localhost/'))net.push(r.url());});
 try{
  if(remote)await p.reload();else await p.goto(pathToFileURL(path.join(dir,'index.html')).href);
  await clickLauncher(p, 'source');await p.locator('#code').fill(sample);await p.locator('#apply').click();
  const initial=await p.evaluate(()=>current()),base=await p.evaluate(()=>sketchStructure.brief().base);
  const plan={schema,base,ops:[{op:'set',id:'source',attrs:{width:110,rx:12}},{op:'add',id:'control',tag:'g'},
    {op:'add',id:'control_box',tag:'rect',parent:'control',attrs:{x:300,y:55,width:95,height:70,rx:8,fill:'#bddce8'}},
    {op:'add',id:'control_title',tag:'text',parent:'control',text:'对照组',attrs:{x:310,y:95,'font-size':16}},
    {op:'connect',id:'link_sc',from:'source',to:'control'}]};
  const quiz=await p.evaluate(({plan,sample})=>{
    const one=ops=>sketchStructure.preview({...plan,ops}).error;
    const good=sketchStructure.preview(plan);
    const claim=sketchStructure.brief(sample),alternate=sketchStructure.preview({...plan,base:claim.base},sample);
    return {good,alternate,unchanged:current(),undone:past.length,manifest:claim,invalid:[
      one([{op:'set',id:'source',attrs:{width:121}},{op:'set',id:'missing',attrs:{x:2}}]),
      one([{op:'set',id:'protected',attrs:{opacity:.5}}]),
      one([{op:'add',id:'fresh',tag:'rect',parent:'protected',attrs:{width:2,height:4}}]),
      one([{op:'set',id:'locked',attrs:{width:125}}]),
      one([{op:'remove',id:'protected'}]),one([{op:'add',id:'source',tag:'g'}]),
      one([{op:'set',id:'source',attrs:{width:0}}]),one([{op:'set',id:'source',attrs:{unsupported:6}}]),
      one([{op:'add',id:'a',tag:'circle',attrs:{r:'4'}}]),one([{op:'add',id:'bad',tag:'foreign',attrs:{x:1}}]),
      one([{op:'connect',id:'no',from:'source',to:'source'}]),
      sketchStructure.preview({...plan,base:'stale'}).error
    ]};
  },{plan,sample});
  assert.equal(quiz.good.ok,true,quiz.good.error);assert.equal(quiz.alternate.ok,true,quiz.alternate.error);
  assert.equal(quiz.unchanged,initial);assert.equal(quiz.good.diff.length,5);assert.ok(quiz.invalid.every(Boolean));assert.ok(quiz.manifest.nodes.some(x=>/^@/.test(x.id)));
  await clickLauncher(p, 'agent-structure');
  const b=k=>p.locator('#as-'+k);
  await b('example').click();assert.equal(await b('apply').isEnabled(),true,await b('status').textContent());
  assert.match(await b('diff').textContent(),/实验组/);assert.equal(await p.evaluate(()=>current()),initial);
  await b('goal').fill('把对照组和实验组连起来');
  if(!remote){
    const dl=p.waitForEvent('download');await b('download').click();const downloaded=await dl;
    const content=JSON.parse(await fs.readFile(await downloaded.path(),'utf8'));assert.equal(content.base,base);
    assert.equal(content.goal,'把对照组和实验组连起来');assert.equal(content.nodes.find(z=>z.id==='locked').locked,true);
  }
  await b('file').setInputFiles({name:'agent.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(plan))});
  await p.waitForFunction(()=>document.querySelector('#as-diff').textContent.includes('link_sc'));
  await p.waitForFunction(()=>document.querySelector('#as-after').naturalWidth>0);
  assert.equal(await p.evaluate(()=>current()),initial);
  await b('apply').click();assert.equal(await p.locator('#structure-dialog').isVisible(),false);
  const result=await p.evaluate(()=>({s:current(),d:root.querySelector('#link_sc').getAttribute('d'),p:past.length}));
  assert.match(result.s,/width="110"/);assert.match(result.s,/对照组/);assert.match(result.d,/^M.+Z$/);assert.equal(result.p,quiz.undone+1);
  const second=await p.evaluate(()=>{
     const cur=sketchStructure.brief().base,basePlan={schema:'svg-sketch/structure-v1',base:cur};
     const reject=sketchStructure.preview({...basePlan,ops:[{op:'remove',id:'source'}]});
     const remove=sketchStructure.preview({...basePlan,ops:[{op:'remove',id:'link_sc'},{op:'remove',id:'source'}]});
     const adjust=sketchStructure.preview({...basePlan,ops:[{op:'set',id:'control_box',attrs:{x:350}}]});
     return {reject,remove,adjust};
  });
  assert.equal(second.reject.ok,false);assert.equal(second.remove.ok,true,second.remove.error);assert.doesNotMatch(second.remove.after,/id="source"/);
  assert.equal(second.adjust.ok,true,second.adjust.error);assert.ok(!second.adjust.after.includes('d="'+result.d+'"'));
  await p.locator('#undo').click();assert.equal(await p.evaluate(()=>current()),initial);await p.locator('#redo').click();assert.match(await p.evaluate(()=>current()),/id="control"/);
  const stale=await p.evaluate(plan=>sketchStructure.apply(plan),plan);assert.equal(stale.ok,false);
  await p.locator('#undo').click();await clickLauncher(p, 'agent-structure');await b('code').fill(JSON.stringify(plan));await b('preview').click();assert.equal(await b('apply').isEnabled(),true);
  await b('code').fill('{');assert.equal(await b('apply').isDisabled(),true);await b('preview').click();assert.match(await b('status').textContent(),/JSON/);await b('close').click();
  assert.equal(await p.evaluate(()=>current()),initial);assert.deepEqual(errors,[]);assert.deepEqual(net,[]);
  console.log('PASS: structural UI and detached API; 5-op plan, rendered linked shape, file roundtrip, stale refusal, single undo/redo, locks, reference integrity, validation and offline operation.');
 }finally{if(remote)await browser.close();else await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
