'use strict';
// node qa-academic.cjs <built app dir> [output folder]. Clipboard is emulated so the user's real clipboard is untouched.
const {chromium}=require('playwright-core'),a=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{const b=await chromium.launch({channel:'msedge',headless:true});try{
 const p=await b.newPage({viewport:{width:1450,height:950},acceptDownloads:true});p.setDefaultTimeout(8500);const errors=[],outside=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))outside.push(r.url());});
 await p.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{write:async items=>{
  if(window.__deny)throw new DOMException('denied','NotAllowedError');const blob=await items[0].getType('image/png');window.__copied=[blob.type,blob.size,...new Uint8Array(await blob.slice(0,4).arrayBuffer())];
 }}});});
 await p.goto(pathToFileURL(path.join(process.argv[2]||'.','index.html')).href);
 const el=id=>p.locator('#'+id),stage=p.locator('#stage>svg');
 await p.evaluate(()=>{if(document.querySelector('dialog[open]')?.id.match(/welcome|start|onboard/i))document.querySelector('dialog[open]').close();});
 async function show(id){const target=el(id);if(!await target.isVisible()&&await el('b14-advanced-toggle').isVisible())await el('b14-advanced-toggle').click();if(!await target.isVisible())await p.evaluate(id=>{const n=document.getElementById(id);if(!n)throw Error('Missing user control '+id);const d=n.closest('details');if(d)d.open=true;},id);await target.click();}
 async function download(button){const ev=p.waitForEvent('download');await button.click();const d=await ev;return fs.readFile(await d.path());}
 await show('new-canvas');await el('canvas-preset').selectOption('toc');if(await el('canvas-discard-confirm').isVisible())await el('canvas-discard-confirm').check();await el('canvas-create').click();a.equal(await stage.getAttribute('width'),'8.25cm');a.equal(await stage.getAttribute('height'),'4.45cm');
 const raw='<svg xmlns="http://www.w3.org/2000/svg" width="8.5cm" height="6.375cm" viewBox="0 0 241 180.75"><rect id="box" x="12" y="5" width="40" height="15" fill="#ff0000"/><path id="thin" d="M15 25h40" stroke="red" stroke-width=".4"/><text id="tiny" x="15" y="43" font-size="5.5" fill="blue">Five</text><g transform="scale(2)"><text id="big" x="40" y="20" font-size="4" fill="green">Eight</text></g><g data-sketch-locked="1"><rect id="fixed" x="77" y="63" width="24" height="30" fill="#00ff00"/></g><g opacity="0"><text id="hidden" x="5" y="8" font-size="1">NO</text></g></svg>';
 await el('file').setInputFiles({name:'journal.svg',mimeType:'image/svg+xml',buffer:Buffer.from(raw)});await stage.locator('#tiny').waitFor();
 const orig=await p.evaluate(()=>current());await show('academic-open');a.match(await el('academic-status').innerText(),/2 项风险/);a.match(await el('academic-risks').innerText(),/5\.50 pt/);a.match(await el('academic-risks').innerText(),/0\.40 pt/);
 await el('academic-paper').selectOption('double');await el('academic-check').click();a.match(await el('academic-status').innerText(),/未检出/);
 await el('academic-paper').selectOption('single');await el('academic-theme').selectOption('mono');await el('academic-see').click();a.ok(await el('academic-preview').isVisible());a.equal(await p.evaluate(()=>current()),orig);
 await el('academic-apply').click();a.ok((await stage.locator('#tiny').getAttribute('style')).includes('Georgia'));a.match(await stage.locator('#thin').getAttribute('style'),/stroke-width/);a.equal(await stage.locator('#fixed').getAttribute('style'),null);
 await show('undo');a.equal(await p.evaluate(()=>current()),orig);
 await show('copy-image');await p.waitForFunction(()=>window.__copied?.[0]==='image/png');a.deepEqual((await p.evaluate(()=>window.__copied)).slice(2),[137,80,78,71]);
 await p.evaluate(()=>window.__deny=true);await show('copy-image');await el('academic-copy-fallback').waitFor();const fallback=await download(el('academic-copy-download'));a.equal(fallback.readUInt32BE(0),0x89504e47);
 async function output(fmt,mode,spec){
  await show('export-options');await el('export-format').selectOption(fmt);await el('export-size').selectOption(mode);await el('export-paper').selectOption(spec);
  return download(el('export-go'));
 }
 const single=await output('png','dpi300','single');a.equal(single.readUInt32BE(16),1004);a.equal(single.readUInt32BE(20),753);const pi=single.indexOf(Buffer.from('pHYs'));a.ok(pi>8);a.equal(single.readUInt32BE(pi+4),11811);a.equal(single.readUInt32BE(pi+8),11811);
 const png=await output('png','dpi600','double');a.equal(png.readUInt32BE(16),4205);a.equal(png.readUInt32BE(20),3154);
 let density=[];for(let i=8;i<png.length;){const n=png.readUInt32BE(i);if(png.toString('ascii',i+4,i+8)==='pHYs')density.push([png.readUInt32BE(i+8),png.readUInt32BE(i+12),png[i+16]]);i+=n+12;}a.deepEqual(density,[[23622,23622,1]]);
 const tif=await output('tiff','dpi300','toc');a.equal(tif.toString('ascii',0,2),'II');a.equal(tif.readUInt16LE(2),42);let ix=tif.readUInt32LE(4),n=tif.readUInt16LE(ix),tags={};for(let j=0;j<n;j++){const o=ix+2+12*j;tags[tif.readUInt16LE(o)]=tif.readUInt16LE(o+2)===3&&tif.readUInt32LE(o+4)===1?tif.readUInt16LE(o+8):tif.readUInt32LE(o+8);}
 a.equal(tags[256],974);a.equal(tags[257],526);a.equal(tags[259],1);a.equal(tags[296],2);a.equal(tif.readUInt32LE(tags[282]),300);a.equal(tags[338],2);a.equal(tif.length,tags[273]+4*974*526);
 if(process.argv[3]){await fs.writeFile(path.join(process.argv[3],'academic-double600.png'),png);await fs.writeFile(path.join(process.argv[3],'academic-toc300.tif'),tif);}
 a.deepEqual(errors,[]);a.deepEqual(outside,[]);console.log('PASS: exact TOC cm, transform-aware physical small-text/stroke thresholds, hidden/locked handling, preview without mutation, one undo, copy PNG/permission-denied download, 1004×753 single-column and 4205×3154 double-column (300/600 DPI, verified pHYs) and 974×526 300-DPI uncompressed RGBA TIFF.');
 }finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});