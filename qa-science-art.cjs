const {openDetails}=require('./test-ui.cjs');
const {clickLauncher} = require('./test-ui.cjs');
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright-core');
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const ctx=await browser.newContext({viewport:{width:1460,height:900}}),p=await ctx.newPage(),errors=[],net=[];
    p.setDefaultTimeout(7000);
    p.on('pageerror',e=>errors.push(e.message));p.on('request',e=>{if(/^https?:/.test(e.url()))net.push(e.url());});
    await p.goto(pathToFileURL(path.resolve(process.argv[2]||'.','index.html')).href);
    const L=k=>p.locator('#'+k),stage=p.locator('#stage > svg'),layer=k=>p.locator('#layers').getByRole('button',{name:k,exact:true}).first(),content=()=>p.evaluate(()=>current());
    const src='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 400" width="680" height="400"><defs><linearGradient id="paint"><stop stop-color="red"/></linearGradient></defs><rect id="A" x="70" y="110" width="95" height="45" fill="#b9dbd0"/><rect id="B" x="415" y="220" width="100" height="50" fill="#ecc695"/></svg>';
    await clickLauncher(p, 'source');await L('code').fill(src);await L('apply').click();const original=await content();
    const frag='<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 80 40"><defs><linearGradient id="paint"><stop stop-color="#0044cc"/></linearGradient><path id="A" d="M1 1l28 15h-27Z"/></defs><use id="B" xlink:href="#A" fill="url(#paint)"/></svg>';
    await clickLauncher(p, 'art-launcher');await L('art-file').setInputFiles({name:'Gradient.svg',mimeType:'image/svg+xml',buffer:Buffer.from(frag)});
    await p.waitForFunction(()=>document.getElementById('art-insert').disabled===false);
    await L('art-save').click();await p.locator('#art-local button').filter({hasText:'Gradient'}).waitFor();await L('art-insert').click();
    let fragments=stage.locator('g[data-sketch-fragment="1"]');assert.equal(await fragments.count(),1);
    async function checkLocalRefs(){return fragments.evaluateAll(gs=>gs.map(g=>{
      const use=g.querySelector('use'),a=g.querySelector('linearGradient'),b=g.querySelector('defs path');
      return [use.getAttribute('fill')==='url(#'+a.id+')',(use.getAttributeNS('http://www.w3.org/1999/xlink','href')||use.getAttribute('href'))==='#'+b.id,a.id,b.id];
    }));}
    let check=await checkLocalRefs();assert.deepEqual(check[0].slice(0,2),[true,true]);assert.notEqual(check[0][2],'paint');assert.notEqual(check[0][3],'A');
    await L('undo').click();assert.equal(await content(),original);
    await L('redo').click();const first=await content();
    await clickLauncher(p, 'art-launcher');await p.locator('#art-local button').filter({hasText:'Gradient'}).click();await L('art-insert').click();
    check=await checkLocalRefs();assert.equal(check.length,2);assert.deepEqual(check[1].slice(0,2),[true,true]);assert.notEqual(check[0][2],check[1][2]);
    await L('undo').click();assert.equal(await content(),first);
    await clickLauncher(p, 'art-launcher');await L('art-source').fill('<g><use href="#A"/></g>');await L('art-prepare').click();await L('art-insert').click();
    assert.match(await L('art-status').innerText(),/片段之外/);assert.equal(await content(),first);
    await L('art-source').fill('<g><rect x="120" y="205" width="80" height="90" onclick="unsupported()" fill="blue"/></g>');await L('art-prepare').click();
    assert.equal(await L('art-insert').isDisabled(),true);await L('art-consent').check();await L('art-insert').click();
    assert.notEqual(await content(),first);assert.ok(!(await content()).includes('onclick'));
    await L('undo').click();assert.equal(await content(),first);
    await clickLauncher(p, 'art-launcher');await p.locator('#art-built').getByRole('button',{name:'显微镜'}).click();await L('art-insert').click();assert.equal(await fragments.count(),2);assert.equal(await stage.locator('g[data-sketch-label="显微镜"]').count(),1);
    await layer('A').click();await L('art-palette-kind').selectOption('muted');await p.locator('#art-swatches button').first().click();assert.equal(await stage.locator('#A').getAttribute('fill'),'#496a81');
    await L('art-paint').selectOption('stroke');await L('art-color').fill('#aabbcc');await L('art-color').dispatchEvent('change');assert.equal(await stage.locator('#A').getAttribute('stroke'),'#aabbcc');
    await openDetails(p,'#c15-connect');await L('draw-connect').click();await layer('A').click();await layer('B').click();
    const pathN=stage.locator('path[data-sketch-connector="1"]'),labelN=stage.locator('text[data-sketch-link-label]');assert.equal(await pathN.count(),1);
    const old=await pathN.getAttribute('d');assert.match(old,/Z$/);
    await L('cnx-route').selectOption('orthogonal');await L('cnx-head').selectOption('both');await L('cnx-pattern').selectOption('dash');await L('cnx-label').fill('照光 80 °C');await L('cnx-apply').click();
    const withStyle=await content(),ortho=await pathN.getAttribute('d');assert.notEqual(ortho,old);assert.match(ortho,/L.*L/);assert.match(await pathN.getAttribute('stroke-dasharray'),/\d/);assert.equal(await pathN.getAttribute('marker-start'),await pathN.getAttribute('marker-end'));assert.equal(await labelN.textContent(),'照光 80 °C');
    const pos=async()=>labelN.evaluate(n=>[n.getAttribute('x'),n.getAttribute('y')]);const was=await pos();
    await layer('B').click();await stage.locator('#B').click({force:true});await p.keyboard.press('ArrowRight');
    assert.notDeepEqual(await pos(),was);assert.notEqual(await pathN.getAttribute('d'),ortho);
    await L('undo').click();assert.deepEqual(await pos(),was);assert.equal(await pathN.getAttribute('d'),ortho);
    await layer('连接线1').click();await L('cnx-head').selectOption('bar');await L('cnx-route').selectOption('curve');await L('cnx-pattern').selectOption('solid');await L('cnx-apply').click();
    assert.match(await pathN.getAttribute('d'),/ Q/);assert.equal(await pathN.getAttribute('marker-start'),null);assert.match(await pathN.getAttribute('marker-end'),/bar/);assert.equal(await pathN.getAttribute('stroke-dasharray'),null);const curved=await content();
    const barPixels=await pathN.evaluate(async path=>{
      const r=path.closest('svg'),id=path.getAttribute('marker-end').slice(5,-1),marker=Array.from(r.querySelectorAll('marker')).find(m=>m.id===id);
      const src='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80" width="120" height="80"><defs>'+new XMLSerializer().serializeToString(marker)+'</defs><path d="M10 40H95" stroke="#ed0000" stroke-width="4" marker-end="url(#'+id+')"/></svg>';
      const image=new Image(),uri=URL.createObjectURL(new Blob([src],{type:'image/svg+xml'}));try{image.src=uri;await image.decode();
        const c=document.createElement('canvas');c.width=120;c.height=80;const g=c.getContext('2d');g.drawImage(image,0,0);
        return Array.from(g.getImageData(95,33,1,1).data);
      }finally{URL.revokeObjectURL(uri);}
    });assert.ok(barPixels[0]>150&&barPixels[3]>120,'exported T-bar should be red above the shaft, got '+barPixels);
    await L('undo').click();assert.equal(await content(),withStyle);await L('redo').click();assert.equal(await content(),curved);
    await layer('连接线1').click();await p.getByRole('button',{name:'删除选中对象',exact:true}).click();assert.equal(await labelN.count(),0);assert.equal(await pathN.count(),0);await L('undo').click();assert.equal(await content(),curved);
    await clickLauncher(p, 'source');await L('code').fill(curved);await L('apply').click();assert.equal(await labelN.count(),1);assert.match(await pathN.getAttribute('d'),/ Q/);
    await p.reload();await clickLauncher(p, 'art-launcher');await p.locator('#art-local button').filter({hasText:'Gradient'}).click();await L('art-delete').click();await L('art-confirm-delete').click();await p.waitForFunction(()=>!document.querySelector('#art-local button'));await L('art-close').click();
    assert.deepEqual(errors,[]);assert.deepEqual(net,[]);console.log('PASS science-art: local file/sanitized fragment, isolated refs, preview consent, built-in icons, durable custom assets, scientific/native colors, legacy/styled arrow, T-bar/bidirectional, dash/route/attached labels, movement/delete/undo/reopen, zero remote requests.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});