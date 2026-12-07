'use strict';
const {clickLauncher} = require('./test-ui.cjs');
// Run against a built copy with NODE_PATH pointing to the installed playwright-core.
// Synthetic SVG on purpose; no external-resource probes or user research data involved.
const a = require('node:assert/strict'), path = require('node:path'), {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');
const dir = path.resolve(process.argv[2] || __dirname);
const NS = 'http://www.w3.org/2000/svg', XL = 'http://www.w3.org/1999/xlink';
const allowedDTD = '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN"\n  "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">';
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
const mathLabel = 'Nanoindentation, AFM ($T_\\mathrm{SL}$)';
const file = '<?xml version="1.0"?>\n<!-- plot -->\n'+allowedDTD+
  '<svg xmlns="'+NS+'" xmlns:xlink="'+XL+'" width="100" height="45" viewBox="0 0 100 45">'+
  '<metadata><rdf:RDF xmlns:rdf="urn:metadata"><rdf:label>Not a drawing layer</rdf:label></rdf:RDF></metadata>'+
  '<defs><style type="text/css">*{stroke-linejoin:round; stroke-linecap:butt}</style></defs>'+
  '<path id="default" stroke-linecap="round" d="M1 2L6 7"/><path id="inline" style="stroke-linecap:square" d="M3 4L8 9"/>'+
  '<g id="text_1"><!-- '+mathLabel+' --><g><text id="math"><tspan x="15" y="14">T</tspan><tspan x="24" y="17">s</tspan></text></g></g>'+
  '<g id="other"><!-- unrelated comment --><text id="ordinary" style="font:italic bold 8px Arial, sans-serif; font-size:11px">Plain</text></g>'+
  '<image id="bitmap" x="0" y="30" width="5" height="5" xlink:href="data:image/png;base64,\r\n  '+png.slice(0,56)+'\n   '+png.slice(56)+'"/>'+
  '</svg>';
(async()=>{
  const browser = await chromium.launch({channel:'msedge',headless:true});
  const page = await browser.newPage({acceptDownloads:true,viewport:{width:1280,height:850}});
  const errors=[], requests=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.route(/^https?:\/\//,r=>{requests.push(r.request().url());return r.abort()});
  try{
    await page.goto(pathToFileURL(path.join(dir,'index.html')).href);
    await page.locator('#file').setInputFiles({name:'mpl-compat.svg',mimeType:'image/svg+xml',buffer:Buffer.from(file)});
    await page.waitForFunction(()=>document.querySelector('#filename').textContent==='mpl-compat.svg');
    const S=page.locator('#stage svg').first();
    a.equal(await page.locator('#fidelity-dialog').isVisible(),false);
    await clickLauncher(page, 'fidelity');
    a.match(await page.locator('#fidelity-title').innerText(),/没有发现影响画面/);
    a.equal(await page.locator('#fidelity-list > li').count(),1);
    a.equal(await page.locator('#fidelity-list > li').getAttribute('data-level'),'info');
    await page.locator('#fidelity-cancel').click();
    a.equal(await S.locator('metadata,style').count(),0);
    a.equal(await S.locator('#math').getAttribute('data-sketch-label-default'),mathLabel);
    a.equal(await S.locator('#text_1').getAttribute('data-sketch-label-default'),mathLabel);
    a.equal(await S.locator('#ordinary').getAttribute('data-sketch-label-default'),null);
    a.equal(await S.locator('tspan').count(),2);
    a.deepEqual(await S.locator('#ordinary').evaluate(n=>[getComputedStyle(n).fontStyle,getComputedStyle(n).fontWeight,getComputedStyle(n).fontSize]),['italic','700','11px']);
    a.deepEqual(await S.locator('#default').evaluate(n=>[getComputedStyle(n).strokeLinecap,getComputedStyle(n).strokeLinejoin]),['butt','round']);
    a.equal(await S.locator('#inline').evaluate(n=>getComputedStyle(n).strokeLinecap),'square');
    a.equal(await S.locator('#bitmap').evaluate(n=>n.href.baseVal),'data:image/png;base64,'+png);
    const extra=await page.evaluate(({NS,png,allowedDTD})=>{
      const wrap=s=>'<svg xmlns="'+NS+'">'+s+'</svg>';
      const invalidDoctypes=['<!DOCTYPE svg>',allowedDTD.replace('1.1//EN','1.0//EN'),allowedDTD+'\n'+allowedDTD];
      const rejected=invalidDoctypes.every(header=>{try{cleaned(header+wrap('<circle r="2"/>'));return false}catch{return true}});
      // Check the entity policy on a benign literal marker in a comment, without any declaration.
      let guard=false;try{cleaned('<!-- ignored words: <!ENTITY -->'+wrap(''))}catch{guard=true}
      const source=wrap('<style>.series{stroke-linejoin:round}</style><metadata><title>meta</title></metadata>');
      const skipped=cleaned(source);
      const images=['data: image/png;base64,'+png,'data:image/png;base64,ab=c','data:image/png;base64,A','data:image/svg+xml;base64,YQ=='];
      const bad=images.every(s=>{const copy=cleaned(wrap('<image href="'+s+'"/>'));return copy.stripped===1&&!copy.r.querySelector('image').hasAttribute('href')});
      const ok=cleaned(allowedDTD.replace(/"/g,"'")+wrap('<path style="font:7.5pt Georgia; stroke-linejoin:bevel"/>'));
      return {rejected,guard,bad,badStyleCount:skipped.stripped,info:skipped.issues.filter(i=>i.kind==='info').length,positive:ok.stripped===0,
        stable:cleaned(current()).stripped===0,commentRemoved:!current().includes('unrelated comment')};
    },{NS,png,allowedDTD});
    a.deepEqual(extra,{rejected:true,guard:true,bad:true,badStyleCount:1,info:1,positive:true,stable:true,commentRemoved:true});
    a.deepEqual(requests,[]);a.deepEqual(errors,[]);
    console.log('PASS: standard DOCTYPE, folded raster, strict rejection categories, CSS cascade, literal font shorthand, math label, non-blocking metadata, round trip and zero network.');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
