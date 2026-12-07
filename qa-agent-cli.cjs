'use strict';
const {spawnSync}=require('node:child_process');
const fs=require('node:fs'),p=require('node:path'),os=require('node:os'),a=require('node:assert/strict');
const app=p.resolve(process.argv[2]||__dirname),cli=p.join(app,'svg-agent.cjs'),temp=fs.mkdtempSync(p.join(os.tmpdir(),'svg-agent-qa-'));
const input=p.join(temp,'input.svg'),plan=p.join(temp,'plan.json'),out=p.join(temp,'out.svg'),review=p.join(temp,'review.json');
const doc='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect id="source" x="30" y="40" width="90" height="50" fill="#d2eddf"/><text id="label" x="35" y="65">Source</text></svg>';
const run=(expected,...args)=>{
 const result=spawnSync(process.execPath,[cli,...args],{encoding:'utf8',windowsHide:true,timeout:45000});
 a.equal(result.status,expected,result.error?.stack||result.stdout+result.stderr);return result;
};
try{
 fs.writeFileSync(input,doc);
 const brief=JSON.parse(run(0,'brief',input).stdout);
 a.ok(brief.base); a.ok(brief.nodes.some(n=>n.id==='source'));
 const content={schema:'svg-sketch/structure-v1',base:brief.base,ops:[{op:'set',id:'source',attrs:{width:160}},{op:'add',id:'control',tag:'rect',attrs:{x:230,y:40,width:90,height:50}},{op:'connect',id:'link_sc',from:'source',to:'control'}]};
 fs.writeFileSync(plan,JSON.stringify(content));
 run(0,'preview',input,plan,review);
 a.ok(JSON.parse(fs.readFileSync(review)).changes.length>=3); a.equal(fs.readFileSync(input,'utf8'),doc); a.equal(fs.existsSync(out),false);
 run(1,'apply',input,plan,out); a.equal(fs.existsSync(out),false);
 run(0,'apply',input,plan,out,'--confirm');
 const next=fs.readFileSync(out,'utf8');a.match(next,/id="source"[^>]*width="160"/);a.match(next,/id="control"/);a.match(next,/data-sketch-connector/);
 run(1,'apply',input,plan,out,'--confirm');a.equal(fs.readFileSync(out,'utf8'),next);
 run(1,'apply',input,plan,input,'--confirm');a.equal(fs.readFileSync(input,'utf8'),doc);
 const stale=p.join(temp,'stale.svg');fs.writeFileSync(stale,doc.replace('width="90"','width="91"'));run(1,'preview',stale,plan);
 console.log('PASS: CLI real Edge brief, preview, confirm-only write, retained original and existing outputs, stale plan rejected.');
}finally{for(const name of ['input.svg','plan.json','out.svg','review.json','stale.svg']){const f=p.join(temp,name);if(fs.existsSync(f))fs.unlinkSync(f)}fs.rmdirSync(temp)}
