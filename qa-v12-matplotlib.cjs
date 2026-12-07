const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'), path=require('node:path'), os=require('node:os');
const {pathToFileURL}=require('node:url');
(async()=>{
 const dir=process.argv[2], remote=process.env.SKETCH_CDP;
 const b=remote?await chromium.connectOverCDP(remote):await chromium.launch({channel:'msedge',headless:true});
 try{
  const p=remote?b.contexts()[0].pages()[0]:await b.newPage({viewport:{width:1320,height:870}});
  p.setDefaultTimeout(7500);
  const err=[],net=[];
  p.on('pageerror',e=>err.push(String(e)));
  p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith('http://mygo.localhost/'))net.push(r.url())});
  if(remote) await p.reload(); else await p.goto(pathToFileURL(path.join(dir,'index.html')).href);
  const counts=[];
  for(let i=1;i<=5;i++){
   const name='mpl-v12-'+i+'.svg', file=path.join(dir,'fixtures',name), raw=await fs.readFile(file,'utf8');
   await p.locator('#file').setInputFiles(file);
   await p.waitForFunction(n=>document.querySelector('#filename').textContent===n,name);
   const stat=await p.evaluate(async data=>{
    const raw=new DOMParser().parseFromString(data,'image/svg+xml');
    const live=document.querySelector('#stage > svg');
    const tally=s=>Object.fromEntries(['g','path','text','tspan','use','image','clipPath'].map(k=>[k,s.querySelectorAll(k).length]));
    const labels=[...live.querySelectorAll('text')].map(n=>n.textContent);
    const originals=[...raw.querySelectorAll('text')].map(n=>n.textContent);
    const raster=r=>[...r.querySelectorAll('image')].map(n=>(n.getAttribute('href')||n.getAttributeNS('http://www.w3.org/1999/xlink','href')||'').replace(/[\t\n\r ]+/g,''));
    const spans=r=>[...r.querySelectorAll('tspan')].map(n=>[n.getAttribute('x'),n.getAttribute('y'),n.textContent]);
    const ordinary=[...live.querySelectorAll('text')].find(n=>n.textContent==='sample position');
    const line=live.querySelector('#line2d_1 path');
    const pixels=source=>new Promise((resolve,reject)=>{
      const img=new Image(),url=URL.createObjectURL(new Blob([source],{type:'image/svg+xml'}));
      img.onerror=()=>{URL.revokeObjectURL(url);reject(Error('SVG could not be rasterized'));};
      img.onload=()=>{try{const c=document.createElement('canvas');c.width=533;c.height=374;const ctx=c.getContext('2d');ctx.drawImage(img,0,0,c.width,c.height);resolve(ctx.getImageData(0,0,c.width,c.height).data);}catch(e){reject(e);}finally{URL.revokeObjectURL(url);}};img.src=url;
    });
    const [reference,imported]=await Promise.all([pixels(data),pixels(new XMLSerializer().serializeToString(live))]);
    let changedPixels=0,mostDifferent=0;
    for(let k=0;k<reference.length;k+=4){let max=0;for(let j=0;j<4;j++)max=Math.max(max,Math.abs(reference[k+j]-imported[k+j]));if(max>3)changedPixels++;mostDifferent=Math.max(mostDifferent,max);}

    return {changedPixels,mostDifferent,before:tally(raw),after:tally(live),originals,labels,beforeRaster:raster(raw),afterRaster:raster(live),beforeSpans:spans(raw),afterSpans:spans(live),fontSize:ordinary?getComputedStyle(ordinary).fontSize:null,join:line?getComputedStyle(line).strokeLinejoin:null,metadata:live.querySelectorAll('metadata').length};
   },raw.replace(/<!DOCTYPE svg PUBLIC "-\/\/W3C\/\/DTD SVG 1\.1\/\/EN"\s+"http:\/\/www\.w3\.org\/Graphics\/SVG\/1\.1\/DTD\/svg11\.dtd">/,''));
   assert.deepEqual(stat.after,stat.before,name+' node counts');
   assert.deepEqual(stat.labels,stat.originals,name+' text');
   assert.deepEqual(stat.beforeSpans,stat.afterSpans,name+' span offsets');
   assert.deepEqual(stat.afterRaster,stat.beforeRaster,name+' embedded image');
   if(i===3) {
    assert.ok(stat.afterRaster[0]?.startsWith('data:image/png;base64,'));
    if(!remote) await p.screenshot({path:path.join(os.tmpdir(),'SVG-Sketchpad-v12-matplotlib.png')});
   }
   if(stat.join) assert.equal(stat.join,'round',name+' default stroke join');
   assert.equal(stat.fontSize,'6.65px',name+' font size');
   assert.equal(stat.metadata,0);
   assert.equal(stat.changedPixels,0,name+' raster difference (max '+stat.mostDifferent+')');
   counts.push(stat.after);
  }
  assert.deepEqual(net,[]);
  assert.deepEqual(err,[]);
  console.log('Five original Matplotlib-generated SVG fixtures:',JSON.stringify(counts));
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
