#!/usr/bin/env node
'use strict';
// A standalone local, one-shot wrapper for the exact same SVG validator as the UI.
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

const HELP = [
  'SVG Sketchpad local Agent CLI (Edge + playwright-core, no listening port)',
  '  node svg-agent.cjs brief   input.svg [brief.json]',
  '  node svg-agent.cjs preview input.svg plan.json [review.json]',
  '  node svg-agent.cjs apply   input.svg plan.json output.svg --confirm',
  '',
  'Without an optional report path, print JSON to stdout. Existing files are',
  'never overwritten. For apply, inspect the preview before passing --confirm.'
].join('\n');
const limits={svg:4*1024*1024,json:512*1024};
const json=v=>JSON.stringify(v,null,2)+'\n';
const expect=(file,suffix)=>{if(typeof file!=='string'||path.extname(file).toLowerCase()!==suffix)throw Error('Expected a '+suffix+' file.');return path.resolve(file)};
async function readLimited(file,limit) {
  const fd=await fs.open(file,'r');
  try {
    const s=await fd.stat();
    if(!s.isFile()||s.size<=0||s.size>limit)throw Error('Input must be a nonempty regular file within '+limit+' bytes.');
    // Read at most limit+1 bytes instead of trusting a potentially changing file size.
    const buffer=Buffer.allocUnsafe(limit+1);let at=0;
    while(at<buffer.length){
      const {bytesRead}=await fd.read(buffer,at,buffer.length-at,at);
      if(!bytesRead)break;
      at+=bytesRead;
    }
    if(at>limit)throw Error('Input exceeded its byte limit during read.');
    return new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,at));
  } finally { await fd.close(); }
}
async function out(file,data) {
  if(!file){process.stdout.write(data);return}
  await fs.writeFile(file,data,{encoding:'utf8',flag:'wx'});
}
async function run(args) {
  if(!args.length||['--help','-h'].includes(args[0])){process.stdout.write(HELP+'\n');return}
  const [mode,...pos]=args;
  let svgFile, planFile, output;
  if(mode==='brief'&&[1,2].includes(pos.length)){
    svgFile=expect(pos[0],'.svg'); if(pos[1])output=expect(pos[1],'.json');
  } else if(mode==='preview'&&[2,3].includes(pos.length)){
    svgFile=expect(pos[0],'.svg');planFile=expect(pos[1],'.json');if(pos[2])output=expect(pos[2],'.json');
  } else if(mode==='apply'&&pos.length===4&&pos[3]==='--confirm'){
    svgFile=expect(pos[0],'.svg');planFile=expect(pos[1],'.json');output=expect(pos[2],'.svg');
  } else throw Error(HELP);
  const source=await readLimited(svgFile,limits.svg);
  const plan=planFile?JSON.parse(await readLimited(planFile,limits.json)):null;
  let playwright;
  try { playwright=require('playwright-core'); }
  catch {throw Error('Node dependency missing: install playwright-core alongside this CLI or set NODE_PATH to its installed directory.');}
  const doc=pathToFileURL(path.join(__dirname,'index.html')).href;
  const browser=await playwright.chromium.launch({channel:'msedge',headless:true});
  let result;
  try {
    const context=await browser.newContext({offline:true,serviceWorkers:'block',acceptDownloads:false});
    await context.route(/^https?:/i,route=>route.abort('blockedbyclient'));
    const page=await context.newPage();
    await page.goto(doc,{waitUntil:'load'});
    result=await page.evaluate(({source,plan,mode})=>{
      const api=globalThis.sketchStructure;
      if(!api||typeof api.brief!=='function'||typeof api.preview!=='function')throw Error('The app is missing its Agent structure module. Build index.html before using the CLI.');
      const imported=cleaned(source);
      if(imported.stripped)throw Error('This SVG would lose '+imported.stripped+' unsupported entries. Review and explicitly save a static copy in the app before using the CLI.');
      const reply=mode==='brief'?api.brief(source):api.preview(plan,source);
      if(!reply||reply.ok===false)throw Error(reply?.error||'Could not validate the SVG/plan.');
      return reply;
    },{source,plan,mode});
  } finally { await browser.close(); }
  if(mode==='brief')await out(output,json(result));
  else {
    if(result.ok!==true||!Array.isArray(result.diff)||typeof result.after!=='string')throw Error('Invalid preview result.');
    if(mode==='preview')await out(output,json({ok:true,changes:result.diff}));
    else {
      if(!result.diff.length)throw Error('No changes to apply.');
      if(Buffer.byteLength(result.after,'utf8')>limits.svg)throw Error('Output exceeds 4 MiB.');
      await out(output,result.after);
      process.stdout.write(json({ok:true,output,changes:result.diff.length}));
    }
  }
}
run(process.argv.slice(2)).catch(e=>{console.error(e.message||e);process.exitCode=1;});
