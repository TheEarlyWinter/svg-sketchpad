const {clickLauncher} = require('./test-ui.cjs');
// v1.2: actual user-facing editor paths, standalone Edge or an already running WebView2.
const {chromium}=require('playwright-core'),a=require('node:assert/strict'),fs=require('node:fs'),
  path=require('node:path'),os=require('node:os'),{pathToFileURL}=require('node:url');
(async()=>{
 const remote=process.env.SKETCH_CDP,dir=process.argv[2];
 const b=remote?await chromium.connectOverCDP(remote):await chromium.launch({channel:'msedge',headless:true});
 try{
  const p=remote?b.contexts()[0].pages()[0]:await b.newPage({viewport:{width:1400,height:850},acceptDownloads:true});
  p.setDefaultTimeout(7000);const bad=[],net=[];
  p.on('pageerror',e=>bad.push(e.message));
  p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith('http://mygo.localhost/'))net.push(r.url())});
  if(remote)await p.reload();else await p.goto(pathToFileURL(path.join(dir,'index.html')).href);
  const id=k=>p.locator('#'+k), s=id('stage').locator(':scope > svg'), n=k=>s.locator('#'+k), lyr=k=>p.locator('#layers button[data-layer-id="'+k+'"]');
  async function load(src){await clickLauncher(p, 'source');await id('code').fill(src);await id('apply').click();await id('dialog').waitFor({state:'hidden'})}
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="640" height="410" viewBox="0 0 640 410">'
   +'<g id="text_7" transform="translate(42 50)"><text id="math-label" font-family="sans-serif"><title>可访问的标签</title>\n '
   +'<tspan id="run-a" x="0" y="0" style="font-size:23px;fill:#a53821">A</tspan>\n '
   +'<tspan x="36" y="0" font-size="23">C</tspan>\n <tspan x="19" y="-3" font-size="14">B</tspan>\n</text></g>'
   +'<g id="card" transform="translate(55 103) rotate(8)"><rect id="card-shell" x="0" y="0" width="110" height="54" fill="#eadbc1"/><text id="card-text" x="55" y="34" text-anchor="middle" font-size="17">短标签</text></g>'
   +'<g id="unbounded" transform="translate(250 50)"><text id="free-label" x="0" y="0" font-size="13">无卡片边界的组</text></g>'
   +'<g id="rot-parent" transform="translate(150 170) rotate(18) scale(.88 1.1)"><rect id="move-target" x="80" y="35" width="85" height="32" fill="#568574" transform="rotate(-14 108 52) scale(1.1 .8)"/></g>'
   +'<rect id="second-target" x="420" y="242" width="54" height="32" fill="#b27b67"/>'
   +'<g id="linked-label"><text id="referenced"><tspan id="used-span" x="35" y="350">T</tspan><tspan x="47" y="346">2</tspan></text><use href="#used-span" transform="translate(60 0)"/></g></svg>';
  await load(svg);
  const art=()=>s.evaluate(x=>{const cp=x.cloneNode(true);cp.querySelectorAll('[data-sketch-select]').forEach(n=>n.removeAttribute('data-sketch-select'));return cp.outerHTML});
  const original=await art();
  await n('run-a').click();a.equal(await n('math-label').getAttribute('data-sketch-select'),'');
  await id('text-merge-open').click();a.equal(await id('text-merge-value').inputValue(),'ABC');
  a.equal(await id('text-merge-dialog').locator('figure').count(),2);
  a.equal(await id('text-merge-dialog').locator('figure').first().locator('tspan').count(),3);
  a.equal(await id('text-merge-dialog').locator('figure').last().locator('tspan').count(),0);
  await id('text-merge-cancel').click();a.equal(await art(),original);
  await id('text-merge-open').click();await id('text-merge-value').fill('检查 ABC');await id('text-merge-confirm').click();
  a.equal(await n('math-label').locator('tspan').count(),0);a.equal(await n('math-label').locator('title').textContent(),'可访问的标签');
  a.equal(await p.getByRole('textbox',{name:'文字',exact:true}).inputValue(),'检查 ABC');
  a.equal(await n('math-label').getAttribute('x'),'0');a.equal(await n('math-label').evaluate(el=>getComputedStyle(el).fontSize),'23px');
  a.equal(await n('math-label').evaluate(el=>getComputedStyle(el).fill),'rgb(165, 56, 33)');
  await id('undo').click();a.equal(await art(),original);await id('redo').click();a.equal(await n('math-label').locator('tspan').count(),0);
  await lyr('referenced').click();await id('text-merge-open').click();a.equal(await id('text-merge-dialog').isVisible(),false);
  a.match(await id('status').textContent(),/引用/);a.equal(await n('referenced').locator('tspan').count(),2);
  await lyr('card-text').click();
  const input=p.getByRole('textbox',{name:'文字',exact:true}),long='这是一条明确超出旋转卡片边界的扩展测试标签';
  await input.fill(long);await input.press('Tab');
  await p.waitForFunction(()=>document.getElementById('text-overflow-note').textContent.includes('卡片'));
  a.equal(await p.locator('.text-overflow-mark').isVisible(),true);await id('text-audit-check').click();
  await p.waitForFunction(()=>document.getElementById('text-audit-list').children.length>0);
  a.match(await id('text-audit-list').textContent(),/卡片/);
  a.equal((await id('text-audit-list').textContent()).includes('无卡片边界'),false);
  const dirty=await art();a.doesNotMatch(dirty,/text-overflow-mark|text-audit/);
  await id('undo').click();await lyr('card-text').click();
  await p.waitForFunction(()=>document.getElementById('text-overflow-note').textContent==='');
  a.equal(await n('card-text').textContent(),'短标签');
  await id('text-audit-close').click();
  const M=()=>n('move-target').evaluate(e=>{const m=e.getScreenCTM();return [m.a,m.b,m.c,m.d,m.e,m.f]});
  const beforeMove=await M(),beforeAttr=await n('move-target').getAttribute('transform');
  for(let i=0;i<8;i++){
    const bb=await n('move-target').boundingBox(),x=Math.round(bb.x+bb.width/2),y=Math.round(bb.y+bb.height/2);
    await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+6,y+4,{steps:3});await p.mouse.up();
  }
  const after=await M(),afterAttr=await n('move-target').getAttribute('transform');a.match(afterAttr,/^matrix\([^()]+\)$/);
  for(let i=0;i<4;i++)a.ok(Math.abs(after[i]-beforeMove[i])<.002,'linear part '+i);
  a.ok(Math.abs(after[4]-beforeMove[4]-48)<.25,'horizontal displacement');a.ok(Math.abs(after[5]-beforeMove[5]-32)<.25,'vertical displacement');
  for(let i=0;i<8;i++)await id('undo').click();a.equal(await n('move-target').getAttribute('transform'),beforeAttr);
  await lyr('move-target').click();await lyr('second-target').click({modifiers:['Shift']});
  for(let i=0;i<6;i++)await p.keyboard.press('ArrowRight');
  a.match(await n('move-target').getAttribute('transform'),/^matrix\([^()]+\)$/);
  a.match(await n('second-target').getAttribute('transform'),/^translate\([^()]+\)$/);
  await lyr('free-label').click();await p.waitForFunction(()=>document.getElementById('text-overflow-note').textContent==='');
  a.deepEqual(bad,[]);a.deepEqual(net,[]);
  console.log('PASS text-tools: full text pointer selection, font-grouped mathtext reading order, visual compare/cancel/manual correction, first style/position, preserved title, referenced span guard, undo/redo, rotated card overflow + no export pollution, 8 compound drags / transformed parent + exact undo, compact multi-move; zero external requests.');
 }finally{if(!remote)await b.close()}
})().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)});
