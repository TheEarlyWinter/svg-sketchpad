'use strict';
const {clickLauncher, launcher, revealLauncher} = require('./test-ui.cjs');
// Run with NODE_PATH pointing to playwright-core: node qa-fidelity.cjs [project-directory]
// Source-only mode builds an isolated temporary HTML if the final index.html is not ready.
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');
const dir = path.resolve(process.argv[2] || __dirname);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'svg-fidelity-'));
let index = path.join(dir, 'index.html');
if (!fs.existsSync(index) || process.env.SKETCH_QA_FROM_SOURCE) {
  const modules = ['novice', 'agent', 'canvas-new', 'draw', 'layout', 'connectors', 'batch-engine', 'batch-ui', 'drafts', 'fidelity'];
  const bundle = ext => modules.map(b => path.join(dir, b + ext)).filter(p => fs.existsSync(p)).map(p => fs.readFileSync(p, 'utf8')).join(ext === '.js' ? '\n;\n' : '\n');
  const template = fs.readFileSync(path.join(dir, 'index.template.html'), 'utf8');
  index = path.join(tmp, 'index.html');
  fs.writeFileSync(index, template.replace('/* EXTENSION_STYLES */', () => bundle('.css')).replace('/* EXTENSION_MODULES */', () => bundle('.js')), 'utf8');
}
const fixture = n => path.join(dir, 'fixtures', n);
const errors = [], network = [];
async function contextPage(b) {
  const ctx = await b.newContext({viewport: {width: 1490, height: 920}, acceptDownloads: true});
  const page = await ctx.newPage();
  // Offline expectations are asserted at the browser request boundary; do not let even a regression reach a server.
  await page.route(/^https?:\/\//, route => { network.push(route.request().url()); return route.abort(); });
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(pathToFileURL(index).href);
  await page.waitForSelector('#stage > svg');
  return {ctx, page};
}
async function download(page, button, dest) {
  const pending = page.waitForEvent('download', {timeout:12000});
  await page.locator('#' + button).click();
  await (await pending).saveAs(dest);
}
async function compareImages(page, source, exported, png, width, height) {
  return page.evaluate(async ({source, exported, png, width, height}) => {
    async function readImage(url) {
      const im = new Image(); im.src = url; await im.decode();
      const c = document.createElement('canvas'); c.width = width; c.height = height;
      const cx = c.getContext('2d', {willReadFrequently:true});
      cx.drawImage(im, 0, 0);
      return cx.getImageData(0, 0, width, height).data;
    }
    async function readSVG(s) {
      const svg = new DOMParser().parseFromString(s, 'image/svg+xml').documentElement;
      svg.setAttribute('width', String(width)); svg.setAttribute('height', String(height));
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], {type:'image/svg+xml'}));
      // Rasterize via the same Edge canvas backend before comparing decoded RGBA.
      // Otherwise a software readback compared with GPU output measures renderer differences.
      try {
        const im=new Image(); im.src=url; await im.decode();
        const c=document.createElement('canvas'); c.width=width; c.height=height;
        c.getContext('2d').drawImage(im,0,0);
        const ref=URL.createObjectURL(await new Promise(resolve=>c.toBlob(resolve,'image/png')));
        try {return await readImage(ref);} finally {URL.revokeObjectURL(ref);}
      } finally { URL.revokeObjectURL(url); }
    }
    const [original, vector, raster] = await Promise.all([readSVG(source), readSVG(exported), readImage('data:image/png;base64,' + png)]);
    function diff(a,b) {
      let changed = 0, significant = 0, max = 0, sum = 0;
      for (let i=0;i<a.length;i+=4) {
        const aa=a[i+3]/255, ba=b[i+3]/255;
        const n = Math.max(Math.abs(a[i]*aa-b[i]*ba), Math.abs(a[i+1]*aa-b[i+1]*ba), Math.abs(a[i+2]*aa-b[i+2]*ba), Math.abs(a[i+3]-b[i+3]));
        if (n) ++changed; if (n>8) ++significant; if (n>max) max=n; sum+=n;
      }
      return {changed, significant, max, meanMaxChannel: Number((sum/(a.length/4)).toFixed(4))};
    }
    let transparent=0, nonempty=0;
    for (let i=3;i<raster.length;i+=4) if (raster[i]===0) ++transparent; else ++nonempty;
    return {sourceToSVG:diff(original,vector), svgToPNG:diff(vector,raster), corners:[raster[3],raster[raster.length-1]],transparent,nonempty};
  }, {source, exported, png, width, height});
}
async function review(b) {
  const {ctx,page}=await contextPage(b);
  try {
    const stage=page.locator('#stage > svg'), badge=launcher(page, 'fidelity'), dialog=page.locator('#fidelity-dialog');
    const snapshot=()=>stage.evaluate(el=>el.outerHTML);
    const before=await snapshot(), input=fixture('fidelity-mixed.svg'), code=fs.readFileSync(input,'utf8');
    assert.equal(await badge.count(),1);
    await page.locator('#file').setInputFiles(input);
    await dialog.waitFor({state:'visible'});
    assert.match(await page.locator('#fidelity-summary').innerText(),/4 处/);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'fidelity-cancel');
    const descriptions=await page.locator('#fidelity-list').textContent();
    for (const name of ['主题样式','淡入动画','图注','外链插图','word-spacing']) assert.ok(descriptions.includes(name),name);
    assert.doesNotMatch(descriptions,/https?:|example\.invalid/);
    assert.equal(await snapshot(),before);
    await page.keyboard.press('Escape');
    assert.equal(await snapshot(),before);
    assert.doesNotMatch(await (await revealLauncher(page, 'fidelity')).innerText(),/4/);
    await clickLauncher(page, 'source'); await page.locator('#code').fill(code); await page.locator('#apply').click();
    await dialog.waitFor({state:'visible'}); await page.locator('#fidelity-cancel').click();
    assert.equal(await snapshot(),before);
    // Textarea values use LF on all platforms; git may check this fixture out with CRLF.
    assert.equal(await page.locator('#code').inputValue(),code.replace(/\r\n?/g,'\n'));
    await page.locator('#apply').click(); await page.locator('#fidelity-proceed').click();
    assert.equal(await stage.locator('style, animate').count(),0);
    assert.equal(await stage.locator('image').getAttribute('href'),null);
    assert.match(await stage.locator('text').getAttribute('style'),/^fill:/);
    assert.doesNotMatch(await stage.locator('text').getAttribute('style'),/word-spacing/);
    assert.match(await (await revealLauncher(page, 'fidelity')).innerText(),/4/);
    await page.locator('#layers').getByRole('button',{name:'色块',exact:true}).click(); await page.keyboard.press('ArrowRight');
    await clickLauncher(page, 'fidelity'); assert.match(await page.locator('#fidelity-summary').innerText(),/4 处/);
    assert.equal(await page.locator('#fidelity-proceed').isVisible(),false);
    await page.locator('#fidelity-cancel').click();
    // A fresh clean installation must clear, even when innocuous style formatting is normalized.
    const normalized='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 30"><rect width="50" height="30" style="fill: #acd; stroke: none;"/></svg>';
    await page.locator('#file').setInputFiles({name:'clean.svg',mimeType:'image/svg+xml',buffer:Buffer.from(normalized)});
    await page.locator('#discard-confirm').click();
    await page.waitForFunction(()=>document.getElementById('filename').textContent==='clean.svg');
    assert.doesNotMatch(await (await revealLauncher(page, 'fidelity')).innerText(),/4/);
    assert.equal(await dialog.isVisible(),false);
    console.log('PASS preflight: file + source; cancel/Escape leave canvas intact; warning lists 4 actual losses; no raw external URL; ordinary edit keeps report; clean import clears.');
  } finally {await ctx.close();}
}
async function diagram(b, name, width, height, options={}) {
  const {ctx,page}=await contextPage(b);
  try {
    const file=options.fixture?fixture(name):path.join(dir,name), source=fs.readFileSync(file,'utf8');
    let reference=source;
    await page.locator('#file').setInputFiles(file);
    if(options.staticMotion){
      const modal=page.locator('#fidelity-dialog');await modal.waitFor({state:'visible'});
      const count=options.staticMotion;
      assert.match(await page.locator('#fidelity-summary').innerText(),new RegExp(count+' 处'));
      const groups=await page.locator('#fidelity-list > li').evaluateAll(items=>items.map(x=>x.dataset.category));
      assert.deepEqual(groups,['motion']);
      reference=await page.evaluate(({source,count})=>{
        const doc=new DOMParser().parseFromString(source,'image/svg+xml');
        const motions=doc.querySelectorAll('animate,animateTransform');
        if(motions.length!==count)throw Error('Unexpected animation count in original pelican fixture.');
        for(const m of motions)m.remove();
        return new XMLSerializer().serializeToString(doc.documentElement);
      },{source,count});
      await page.locator('#fidelity-proceed').click();
    }
    await page.waitForFunction(n=>document.getElementById('filename').textContent===n,name);
    const stage=page.locator('#stage > svg');
    assert.equal(await page.locator('#fidelity-dialog').isVisible(),false,name);
    const badge=await (await revealLauncher(page, 'fidelity')).innerText();
    if(options.staticMotion){assert.match(badge,new RegExp(String(options.staticMotion)));assert.equal(await stage.locator('animate,animateTransform').count(),0)}
    else assert.doesNotMatch(badge,/\d/);
    const geometry=await stage.boundingBox();
    assert.ok(geometry.width>0&&geometry.height>0);
    const saved=path.join(tmp,name), png=path.join(tmp,name+'.png');
    await download(page,'save',saved); await download(page,'png',png);
    const bytes=fs.readFileSync(png);
    assert.equal(bytes.readUInt32BE(16),width,name+' PNG width'); assert.equal(bytes.readUInt32BE(20),height,name+' PNG height');
    const result=await compareImages(page,reference,fs.readFileSync(saved,'utf8'),bytes.toString('base64'),width,height);
    assert.ok(result.nonempty>50);
    if(options.alpha) {assert.deepEqual(result.corners,[0,0]);assert.ok(result.transparent>width*height*.5);}
    // SVG drawn by Chromium's software canvas and a PNG exported by a GPU-backed canvas
    // can differ at antialiased boundaries. Bound both the fraction and the average error.
    assert.ok(result.svgToPNG.significant<=Math.ceil(width*height*.001) && result.svgToPNG.meanMaxChannel<.25,name+' SVG vs PNG: '+JSON.stringify(result));
    assert.ok(result.sourceToSVG.significant<=Math.ceil(width*height*(options.linked?.0002:0)),name+' original source vs SVG: '+JSON.stringify(result));
    if(options.science) {
      assert.equal(await stage.locator('tspan').count(),5);
      assert.equal(await stage.locator('linearGradient').count(),1);assert.equal(await stage.locator('marker').count(),1);
      assert.equal(await stage.locator('#光照方向').getAttribute('marker-end'),'url(#arrow-head)');
      await page.locator('#layers').getByRole('button',{name:'标题次行',exact:true}).click();
      const edit=page.locator('#fields label').filter({hasText:/^文字$/}).locator('input');
      await edit.fill('照光 / 恢复'); await edit.press('Tab');
      assert.equal(await stage.locator('#标题次行').textContent(),'照光 / 恢复');
      assert.equal(await stage.locator('#标题首行').textContent(),'光响应材料');
      await page.locator('#undo').click();
      assert.equal(await stage.locator('#标题次行').textContent(),'相态变化示意 · 非实验结果');
    }
    if(options.linked) {
      const d=()=>stage.locator('[data-sketch-connector]').evaluateAll(a=>a.map(p=>p.getAttribute('d')));
      const old=await d(); assert.equal(old.length,2);
      await page.locator('#layers').getByRole('button',{name:'照光',exact:true}).click();
      await page.keyboard.press('Shift+ArrowRight'); assert.notDeepEqual(await d(),old);
      await page.locator('#undo').click(); assert.deepEqual(await d(),old);
    }
    console.log('PASS '+name+': '+width+'×'+height+'; preview '+geometry.width.toFixed(1)+'×'+geometry.height.toFixed(1)+'; '+JSON.stringify(result));
  } finally {await ctx.close();}
}
(async()=>{
  const b=await chromium.launch({channel:'msedge',headless:true});
  try {
    await review(b);
    await diagram(b,'fidelity-science.svg',1440,600,{fixture:true,science:true});
    await diagram(b,'fidelity-transparent.svg',456,264,{fixture:true,alpha:true});
    await diagram(b,'pelican-demo.svg',1760,1060,{staticMotion:7});
    await diagram(b,'linked-flowchart-demo.svg',1800,1040,{linked:true});
    assert.deepEqual(errors,[]); assert.deepEqual(network,[]);
    console.log('PASS zero external requests / uncaught errors. Browser artifacts: '+tmp);
  } finally {await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
