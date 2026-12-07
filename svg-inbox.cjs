#!/usr/bin/env node
'use strict';

/* One-shot handoff to a user's explicitly enabled local Sketchpad queue. */
const fs=require('node:fs/promises'), path=require('node:path'), http=require('node:http');
const usage=()=>'Usage: set SKETCHPAD_RECEIVE_URL and SKETCHPAD_RECEIVE_TOKEN from the desktop app, then run node svg-inbox.cjs input.svg';
const max=4*1024*1024;
async function send(){
 const [, ,file,...more]=process.argv;
 if(!file||file==='--help'||more.length){console.log(usage());if(more.length)process.exitCode=2;return;}
 const endpoint=process.env.SKETCHPAD_RECEIVE_URL||'',key=process.env.SKETCHPAD_RECEIVE_TOKEN||'';
 const match=endpoint.match(/^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})\/v1\/svg$/);
 if(!match||+match[1]>65535||!/[a-f0-9]/.test(key)||!(/^[a-f0-9]{64}$/.test(key)))throw Error('An enabled, local-only address and current-run credential are required. '+usage());
 if(path.extname(file).toLowerCase()!=='.svg')throw Error('Choose a UTF-8 .svg file.');
 const fd=await fs.open(file,'r');
 let bytes;try{
   const info=await fd.stat();if(!info.isFile()||info.size<1||info.size>max)throw Error('SVG must be a non-empty regular file ≤4 MiB.');
   const buffer=Buffer.allocUnsafe(max+1);let pos=0,n;
   while(pos<buffer.length&&((n=(await fd.read(buffer,pos,buffer.length-pos,pos)).bytesRead)>0))pos+=n;
   if(pos<1||pos>max)throw Error('SVG is empty or larger than 4 MiB.');
   bytes=buffer.subarray(0,pos);new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 }finally{await fd.close();}
 const agent=new http.Agent({keepAlive:false,maxSockets:1});
 try{
   const res=await new Promise((yes,no)=>{
     const req=http.request({protocol:'http:',hostname:'127.0.0.1',port:+match[1],method:'POST',path:'/v1/svg',agent,
       headers:{Authorization:'Bearer '+key,'Content-Type':'image/svg+xml','Content-Length':bytes.length,'X-Sketch-Name':encodeURIComponent(path.basename(file).slice(0,150))}},res=>{
       let result='';res.setEncoding('utf8');
       res.on('data',s=>{result+=s;if(result.length>8192)req.destroy(Error('Receiver response is too long.'));});
       res.on('end',()=>res.statusCode===202?yes(result):no(Error('The local receiver declined the request (HTTP '+res.statusCode+').')));res.on('error',no);
     });
     req.setTimeout(9500,()=>req.destroy(Error('Local receiver timed out.')));
     req.on('error',no);req.end(bytes);
   });
   const accepted=JSON.parse(res);
   if(accepted.status!=='pending_review'||!(/^[a-f0-9]{24}$/.test(accepted.id)))throw Error('Unexpected local response.');
   console.log('Queued for manual review (ID '+accepted.id+'). No file or canvas was changed.');
 }finally{agent.destroy();}
}
send().catch(e=>{console.error(e.message);process.exitCode=1;});
