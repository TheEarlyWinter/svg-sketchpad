const {clickLauncher} = require('./test-ui.cjs');
/* SVG Sketchpad science batch: real toolbar, previews, native undo, isolated
   file set with independent XML + ZIP reference checks. */
const {chromium}=require('playwright-core'),a=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os'),{pathToFileURL}=require('node:url');
const dir=process.argv[2],remote=process.env.SKETCH_CDP;
if(!dir)throw Error('Usage: node qa-science-batch.cjs DIRECTORY');
const svg=(n='one')=>'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="130" viewBox="0 0 200 130"><defs><linearGradient id="shade"><stop offset="0" stop-color="#336699"/></linearGradient></defs><g id="inherit-'+n+'" font-size="7.65" fill="#4377a9"><text id="term" x=".22" y="2.48">Old + Old</text><text id="span" x="15" y="30" style="font-size: 5.35px"><tspan font-size="4.9pt">Small</tspan></text><text id="math"><tspan x="20">O</tspan><tspan x="30">ld</tspan></text></g><rect id="box" x="4.74" y="4.89" width="10" height="20" fill="url(#shade)" stroke="#112233"/><rect id="dark" x="15" width="20" height="20" fill="#555"/><g transform="rotate(5)"><circle id="turn" cx="2.48" cy="2.44" r="2"/></g><rect id="pinned" x="2.48" y="2.46" width="10" height="5" data-sketch-node="sn-1"/><path id="route" d="M15.22 0L5.35 50" stroke="rgba(10,20,30,.5)" fill="none"/></svg>';
function decodeZip(b){
  const records=[],names=new Set();
  let x=0;while(b.readUInt32LE(x)===0x04034b50){
    a.equal(b.readUInt16LE(x+6),0x800);a.equal(b.readUInt16LE(x+8),0);
    const crc=b.readUInt32LE(x+14),sz=b.readUInt32LE(x+18),len=b.readUInt16LE(x+26),extra=b.readUInt16LE(x+28);
    a.equal(sz,b.readUInt32LE(x+22));const name=b.subarray(x+30,x+30+len).toString('utf8');a.ok(!names.has(name));names.add(name);
    const from=x+30+len+extra,data=b.subarray(from,from+sz);let ref=0xffffffff;for(const v of data){ref^=v;for(let i=0;i<8;i++)ref=ref&1?(ref>>>1)^0xedb88320:ref>>>1;}a.equal((~ref)>>>0,crc);
    records.push({name,body:data.toString('utf8'),offset:x});x=from+sz;
  }
  const central=x;
  for(const rec of records){a.equal(b.readUInt32LE(x),0x02014b50);a.equal(b.readUInt32LE(x+42),rec.offset);const n=b.readUInt16LE(x+28);a.equal(b.subarray(x+46,x+46+n).toString('utf8'),rec.name);x+=46+n+b.readUInt16LE(x+30)+b.readUInt16LE(x+32);}
  a.equal(b.readUInt32LE(x),0x06054b50);a.equal(b.readUInt32LE(x+16),central);a.equal(b.readUInt32LE(x+12),x-central);a.equal(b.readUInt16LE(x+10),records.length);a.equal(x+22,b.length);return records;
}
(async()=>{
const b=remote?await chromium.connectOverCDP(remote):await chromium.launch({channel:'msedge',headless:true});
try{
  const p=remote?b.contexts()[0].pages()[0]:await b.newPage({viewport:{width:1280,height:900},acceptDownloads:true});
  p.setDefaultTimeout(8000);
  const errors=[],network=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/i.test(r.url())&&!r.url().startsWith('http://mygo.localhost/'))network.push(r.url())});
  if(remote)await p.reload();else await p.goto(pathToFileURL(path.join(dir,'index.html')).href);
  await clickLauncher(p, 'source');await p.locator('#code').fill(svg());await p.locator('#apply').click();a.equal(await p.locator('#dialog').isVisible(),false);
  const sb=n=>p.locator('#sb-'+n), getter=()=>p.evaluate(()=>current());
  const initial=await getter();
  await clickLauncher(p, 'science-batch');await sb('preview').click();a.match(await sb('feedback').innerText(),/至少一种/);
  for(const k of ['font','color','grid','term'])await sb(k).check();
  await sb('from').fill('Old');await sb('to').fill('New term');
  await p.locator('#sb-workspace .sb-notes summary').click();await sb('export-rule').click();const rules=JSON.parse(await sb('json').inputValue());a.equal(rules.schema,'svg-sketchpad/science-batch-1');a.equal(rules.font.levels.length,5);
  await sb('levels').fill('1,2');await sb('preview').click();a.match(await sb('feedback').innerText(),/5 个/);a.equal(await sb('commit').isDisabled(),true);
  await sb('import-rule').click();a.equal(await sb('levels').inputValue(),'5, 6, 7, 8, 10');await p.locator('#sb-workspace .sb-notes summary').click();
  await sb('preview').click();a.equal(await sb('commit').isEnabled(),true);a.match(await sb('skips').innerText(),/逐字定位/);a.equal(await getter(),initial);
  await p.waitForFunction(()=>document.querySelector('#sb-after').naturalWidth>0);
  await sb('step').fill('0.5');a.equal(await sb('commit').isDisabled(),true);await sb('step').fill('.25');await sb('preview').click();
  await sb('commit').click();a.equal(await sb('workspace').isVisible(),false);
  const vals=await p.evaluate(()=>{const el=id=>root.querySelector('#'+id);return {term:el('term').textContent,math:el('math').textContent,termFont:el('term').getAttribute('font-size'),group:el('inherit-one').getAttribute('font-size'),fill:el('inherit-one').getAttribute('fill'),x:el('term').getAttribute('x'),y:el('term').getAttribute('y'),boxX:el('box').getAttribute('x'),boxY:el('box').getAttribute('y'),boxFill:el('box').getAttribute('fill'),gray:el('dark').getAttribute('fill'),css:el('span').style.fontSize,span:el('span').firstElementChild.getAttribute('font-size'),pinned:el('pinned').getAttribute('x'),turn:el('turn').getAttribute('cx'),d:el('route').getAttribute('d'),stroke:el('route').getAttribute('stroke')};});
  a.deepEqual(vals,{term:'New term + New term',math:'Old',termFont:null,group:'8',fill:'#4477AA',x:'0.25',y:'2.5',boxX:'4.75',boxY:'5',boxFill:'url(#shade)',gray:'#555',css:'5px',span:'5.25pt',pinned:'2.48',turn:'2.48',d:'M15.22 0L5.35 50',stroke:'rgba(10,20,30,.5)'});
  await p.locator('#undo').click();a.equal(await getter(),initial);await p.locator('#redo').click();a.match(await getter(),/New term/);await p.locator('#undo').click();
  await clickLauncher(p, 'science-batch');await sb('files-mode').click();
  const bundle=['图1.svg','图2.svg','图3.svg','图4.svg','图5.svg'].map((name,i)=>({name,mimeType:'image/svg+xml',buffer:Buffer.from(svg('set'+i))}));
  bundle.push({name:'图1.svg',mimeType:'image/svg+xml',buffer:Buffer.from(svg('duplicate'))});
  bundle.push({name:'空.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="9"/></svg>')});
  bundle.push({name:'坏.svg',mimeType:'image/svg+xml',buffer:Buffer.from('not a figure')});
  bundle.push({name:'动.svg',mimeType:'image/svg+xml',buffer:Buffer.from(svg('motion').replace('</svg>','<animate attributeName="opacity" from=".2" to="1" dur="2s"/></svg>'))});
  await sb('files').setInputFiles(bundle);await sb('preview').click();await p.waitForFunction(()=>document.querySelector('#sb-commit').textContent.includes('6 份'));
  a.equal(await sb('docs').locator('.sb-doc').count(),9);a.match(await sb('feedback').innerText(),/1 份无法读取/);a.match(await sb('docs').innerText(),/未命中/);
  await sb('docs').getByRole('button',{name:/图5\.svg/}).click();a.match(await sb('breakdown').innerText(),/图5/);
  await sb('docs').getByRole('checkbox').check();a.match(await sb('commit').textContent(),/7 份/);
  if(!remote){
    const download=p.waitForEvent('download');await sb('commit').click();
    const ev=await download;const file=await ev.path();const entries=decodeZip(fs.readFileSync(file));a.deepEqual(entries.map(x=>x.name),['图1-整理.svg','图2-整理.svg','图3-整理.svg','图4-整理.svg','图5-整理.svg','图1-整理-2.svg','动-整理.svg']);
    for(const x of entries){a.match(x.body,/New term \+ New term/);a.ok(!x.body.includes('<animate'));a.match(x.body,/id="box" x="4.75"/);}
    const previewPath=path.join(os.tmpdir(),'SVG-Sketchpad-v12-batch.png');await p.screenshot({path:previewPath});
  }
  await sb('x').click();a.equal(await getter(),initial);
  const split=await p.evaluate(()=>{const tool=globalThis.sketchScienceBatch,rec=tool.defaults();rec.term={on:true,from:'Old',to:'New'};const planned=tool.plan(root,rec),txt=planned.r.querySelector('#math');return [...txt.children].map(s=>[s.textContent,s.getAttribute('x')]);});a.deepEqual(split,[['N','20'],['ew','30']]);
  a.deepEqual(errors,[]);a.deepEqual(network,[]);
  console.log('PASS batch studio: configurable tiers/palette/grid, scoped terms, rule JSON, detached preview + stale invalidation, native undo/redo, '+(remote?'WebView2 set review':'7-output UTF-8 ZIP including 5 figures with CRC/central-directory checks')+', preserve canvas/fixtures, safe skip/loss consent, no external requests.');
}finally{if(!remote)await b.close();else await b.close().catch(()=>{});}
})().catch(e=>{console.error(e);process.exitCode=1});
