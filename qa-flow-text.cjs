/* Drive the actual text↔SVG feature. Use a disposable WebView if SKETCH_CDP is supplied. */
'use strict';
const {clickLauncher} = require('./test-ui.cjs');
const {chromium}=require('playwright-core'),a=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs/promises'),{pathToFileURL}=require('node:url');
const dir=path.resolve(process.argv[2]||__dirname),remote=process.env.SKETCH_CDP;
const native='<svg xmlns="http://www.w3.org/2000/svg" width="500" height="220" viewBox="0 0 500 220"><text id="old_title" x="15" y="30">原有图稿</text></svg>';
const ordinary='<svg xmlns="http://www.w3.org/2000/svg" width="500" height="220" viewBox="0 0 500 220"><defs><marker id="h" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10Z"/></marker></defs><g><rect x="25" y="60" width="130" height="60"/><text x="40" y="95">普通节点甲</text></g><rect x="320" y="60" width="120" height="60"/><text x="335" y="95">普通节点乙</text><line x1="157" y1="90" x2="319" y2="90" stroke="#222" marker-end="url(#h)"/></svg>';
(async()=>{
const b=remote?await chromium.connectOverCDP(remote):await chromium.launch({channel:'msedge',headless:true});
try{
 const p=remote?b.contexts()[0].pages()[0]:await b.newPage({viewport:{width:1280,height:900},acceptDownloads:true});
 p.setDefaultTimeout(10000);const errors=[],req=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/i.test(r.url())&&!r.url().startsWith('http://mygo.localhost/'))req.push(r.url());});
 if(remote)await p.reload();else await p.goto(pathToFileURL(path.join(dir,'index.html')).href);
 // In a grouped toolbar the native button may live in a closed menu. Triggering its
 // real button action here keeps the test independent of the chosen workbench layout.
 const activate=id=>clickLauncher(p,id);
 const load=async source=>{await activate('source');await p.locator('#code').fill(source);await p.locator('#apply').click();};
 const get=()=>p.evaluate(()=>current()),ft=id=>p.locator('#ft-'+id);
 await load(native);const original=await get(),depth=await p.evaluate(()=>past.length);
 const pure=await p.evaluate(()=>{
   const s=sketchFlowText;
   const g=s.parse('A -> B | C -> D\nB -> D\n"带 -> 的名字"');
   const bad=['','A->','A->|B','"未关闭','A->A','A-[未闭合 ->B','A -> '+'x'.repeat(85),Array.from({length:33},(_,i)=>'N'+i).join('\n')].map(t=>{try{s.parse(t);return false}catch{return true}});
   const loop=s.preview('启动 -> 循环\n循环 -> 检查 -> 循环\n检查 -> 完成',{mode:'new',direction:'TB'});
   const seq=s.parse('1. 起点\n2. 终点');return {g,bad,loop,seq};
 });
 a.deepEqual(pure.seq.nodes,['起点','终点']);a.equal(pure.seq.edges.length,1);a.equal(pure.g.nodes.length,5);a.equal(pure.g.edges.length,4);a.ok(pure.bad.every(Boolean));a.equal(pure.loop.ok,true,pure.loop.error);a.match(pure.loop.after,/data-sketch-route="curve"/);a.match(pure.loop.notes.join(''),/循环/);a.equal(await get(),original);
 await activate('flow-text');await ft('sample').click();await ft('preview').click();a.equal(await ft('commit').isEnabled(),true,await ft('info').textContent());
 await p.waitForFunction(()=>document.querySelector('#ft-image').naturalWidth>0);a.match(await ft('stats').textContent(),/5 个可编辑节点/);a.equal(await get(),original);
 await ft('direction').selectOption('TB');a.equal(await ft('commit').isDisabled(),true);await ft('preview').click();await ft('commit').click();
 const made=await p.evaluate(()=>({old:!!root.querySelector('#old_title'),bounds:root.viewBox.baseVal.height,boxes:root.querySelectorAll('g[data-sketch-flow-node]').length,paths:[...root.querySelectorAll('path[data-sketch-connector]')].map(n=>n.getAttribute('d')),labels:[...root.querySelectorAll('text[data-sketch-link-label]')].map(n=>n.textContent),history:past.length}));
 a.equal(made.old,true);a.ok(made.bounds>220);a.equal(made.boxes,5);a.equal(made.paths.length,5);a.ok(made.paths.every(d=>/^M/.test(d)));a.deepEqual(made.labels,['照光','避光']);a.equal(made.history,depth+1);
 await activate('flow-text');await ft('describe').click();a.match(await ft('outline').inputValue(),/光照组 → 性能测量（照光）/);a.match(await ft('caption').inputValue(),/分别连向/);a.match(await ft('caption').inputValue(),/汇入/);
 if(!remote){const event=p.waitForEvent('download');await ft('save').click();const item=await event;const txt=await fs.readFile(await item.path(),'utf8');a.match(txt,/图注草稿/);a.match(txt,/关系大纲/);}
 await ft('close').click();await activate('undo');a.equal(await get(),original);await activate('redo');a.match(await get(),/data-sketch-flow-node/);await activate('undo');
 await activate('flow-text');await ft('input').fill('新图节点甲 -> 新图节点乙');await ft('mode').selectOption('new');await ft('preview').click();await ft('commit').click();a.doesNotMatch(await get(),/old_title/);await activate('undo');a.equal(await get(),original);
 await activate('flow-text');await ft('input').fill('A -> B');await ft('preview').click();await p.evaluate(()=>root.querySelector('#old_title').setAttribute('fill','#475347'));await ft('commit').click();a.match(await ft('info').textContent(),/画布已改变/);a.equal(await ft('commit').isDisabled(),true);await ft('close').click();
 const existing=await fs.readFile(path.join(dir,'linked-flowchart-demo.svg'),'utf8');
 await load(existing);await activate('flow-text');await ft('describe').click();a.match(await ft('caption').inputValue(),/预处理 → 照光 → 表征/);await ft('close').click();
 await load(ordinary);await activate('flow-text');await ft('describe').click();a.match(await ft('outline').inputValue(),/推测/);a.match(await ft('outline').inputValue(),/普通节点甲 → 普通节点乙/);a.match(await ft('caption').inputValue(),/需核对/);await ft('close').click();
 await load(ordinary.replace(' marker-end="url(#h)"',''));await activate('flow-text');await ft('describe').click();a.match(await ft('outline').inputValue(),/普通节点甲 — 普通节点乙/);await ft('close').click();
 // Cross-module invariant: preserve exactly [frame, caption]. Editing frame geometry
 // updates the label in detached CLI previews exactly as the live editor does.
 const pair='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 300"><g id="card" data-sketch-caption-group="1"><rect id="frame" x="20" y="30" width="100" height="60"/><text id="cap" data-sketch-caption="1" x="70" y="60" text-anchor="middle" dominant-baseline="central">卡片</text></g></svg>';
 const cross=await p.evaluate(pair=>{
   const api=sketchStructure, mk=(ops,src)=>api.preview({schema:'svg-sketch/structure-v1',base:api.brief(src).base,ops},src);
   const edit=mk([{op:'set',id:'frame',attrs:{width:200}}],pair);
   const renameStyle=mk([{op:'set',id:'cap',attrs:{fill:'#224466'}}],pair);
   const removeGroup=mk([{op:'remove',id:'card'}],pair);
   const bad=[
     mk([{op:'remove',id:'frame'}],pair),mk([{op:'remove',id:'cap'}],pair),mk([{op:'add',id:'new_text',parent:'card',tag:'text',text:'多余'}],pair),
     mk([{op:'set',id:'cap',attrs:{x:20}}],pair),mk([{op:'set',id:'frame',attrs:{width:200}}],pair.replace('id="cap"','id="cap" data-sketch-locked="1"'))
   ];return {edit,renameStyle,removeGroup,bad};
 },pair);
 a.equal(cross.edit.ok,true,cross.edit.error);a.match(cross.edit.after,/id="cap"[^>]*x="120"/);a.ok(cross.edit.diff.some(e=>e.op==='caption'));a.equal(cross.renameStyle.ok,true);a.equal(cross.removeGroup.ok,true);a.ok(cross.bad.every(q=>!q.ok));
 await load(native);await activate('flow-text');await ft('describe').click();a.match(await ft('caption').inputValue(),/未识别/);a.match(await ft('outline').inputValue(),/原有图稿/);await ft('close').click();a.deepEqual(errors,[]);a.deepEqual(req,[]);
 console.log('PASS text ⇄ flow: bounded parser, branching/merge/cycles, editable native nodes/labels/links, LR/TB and append/replacement, previews, atomic undo/redo, stale rejection, legacy and generic SVG captions with explicit uncertainty, text export and no network.');
}finally{await b.close().catch(()=>{});}
})().catch(e=>{console.error(e);process.exitCode=1;});
