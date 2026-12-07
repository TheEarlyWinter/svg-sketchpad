'use strict';

// Run against the built v1.4 bundle. Native runs use isolated WebView profiles.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const {spawn} = require('node:child_process');
const {setTimeout: wait} = require('node:timers/promises');

const root = __dirname;
const flags = new Set(process.argv.slice(2));
const known = new Set(['--browser', '--native', '--native-picker']);
const selected = flag => flags.has(flag) || flags.size === 0 && flag !== '--native-picker';
const tests = [
  'qa.cjs','qa-v02.cjs','qa-v03.cjs','qa-v04.cjs','qa-v05.cjs','qa-v06.cjs',
  'qa-v07.cjs','qa-v08.cjs','qa-v09.cjs','qa-v10.cjs','qa-v11.cjs','qa-v12-matplotlib.cjs',
  'qa-academic.cjs','qa-agent-cli.cjs','qa-agent-structure.cjs','qa-appearance14.cjs',
  'qa-beginner14.cjs','qa-export13.cjs','qa-fidelity.cjs','qa-flow-text.cjs','qa-matplotlib.cjs',
  'qa-objects.cjs','qa-photo-templates14.cjs','qa-science-art.cjs','qa-science-batch.cjs',
  'qa-storage-idb.cjs','qa-text-tools.cjs','qa-v13-camera-export.cjs',
  'qa-v14-science-geometry.cjs','qa-viewport.cjs',
  'qa-compact15.cjs','qa-large15.cjs','qa-paint15.cjs','qa-precision15.cjs','qa-panel15.cjs'
];
const env = {...process.env};
delete env.SKETCH_CDP;
delete env.SKETCH_QA_FROM_SOURCE;
const results = [];
const exe = path.join(root,'SVG-Sketchpad-v15-Preview.exe');
let dir;
const command = (name,args=[]) => [process.execPath,[path.join(root,name),...args]];
function processResult(bin,args,settings,timeout=120000) {
  return new Promise(resolve => {
    const child=spawn(bin,args,{cwd:root,env:settings,windowsHide:true,stdio:['ignore','pipe','pipe']});
    let output='', expired=false;
    child.stdout.on('data',b=>output+=b.toString());
    child.stderr.on('data',b=>output+=b.toString());
    const timer=setTimeout(()=>{expired=true;child.kill()},timeout);
    child.once('error',error=>{clearTimeout(timer);resolve({ok:false,output:output+String(error)})});
    child.once('close',code=>{clearTimeout(timer);resolve({ok:code===0&&!expired,output:output+(expired?'\nTimed out.':'')})});
  });
}
async function run(label,name,args,settings) {
  const [bin,cmd]=command(name,args);
  const result=await processResult(bin,cmd,settings);
  record(label,result.ok,result.output);
  return result.ok;
}
function record(label,ok,output='') {
  results.push({label,ok,output:output.trim()});
  console.log((ok?'PASS ':'FAIL ')+label);
  if(!ok&&output.trim())console.error(output.trim());
}
async function unusedPort() {
  const server=net.createServer();
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  const port=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  return port;
}
async function withDesktop(profile,job) {
  const port=await unusedPort(), endpoint='http://127.0.0.1:'+port;
  const settings={...env,SKETCH_CDP:endpoint,WEBVIEW2_USER_DATA_FOLDER:path.join(dir,profile),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port='+port};
  const child=spawn(exe,[],{cwd:root,env:settings,windowsHide:true,stdio:'ignore'});
  const closed=new Promise(resolve=>child.once('close',resolve));
  let spawnError;
  child.on('error',error=>{spawnError=error});
  try {
    let ready=false;
    for(let i=0;i<100;i++){
      if(spawnError)throw spawnError;
      if(child.exitCode!==null)throw Error('Desktop exited before WebView was ready');
      try {
        const res=await fetch(endpoint+'/json/list',{signal:AbortSignal.timeout(500)});
        if(res.ok&&(await res.json()).some(p=>p.url.startsWith('http://mygo.localhost/'))){ready=true;break}
      }catch{}
      await wait(125);
    }
    if(!ready)throw Error('Sandboxed desktop WebView did not start');
    await job(settings);
  }finally{
    if(child.exitCode===null&&!spawnError)child.kill();
    await Promise.race([closed,wait(1500)]);
  }
}
async function desktopCase(label,profile,script,args){
  try { return await withDesktop(profile,s=>run(label,script,args,s)); }
  catch(e){record(label,false,String(e));}
}
async function main() {
  for(const flag of flags)if(!known.has(flag))throw Error('Unknown option: '+flag);
  if(selected('--browser')&&!fs.existsSync(path.join(root,'index.html')))throw Error('Build the offline HTML first.');
  if((selected('--native')||selected('--native-picker'))&&(process.platform!=='win32'||!fs.existsSync(exe)))
    throw Error('Native checks need a built Windows executable.');
  dir=fs.mkdtempSync(path.join(os.tmpdir(),'sketchpad-regression-'));
  try{
    if(selected('--browser')){
      let i=0;
      async function worker(){for(let j;(j=i++)<tests.length;)await run(tests[j],tests[j],[root],env);}
      await Promise.all([worker(),worker()]);
    }
    if(selected('--native')){
      await desktopCase('Windows draft: write','draft-profile','qa-v06-restart.cjs',['write']);
      await desktopCase('Windows draft: restore after restart','draft-profile','qa-v06-restart.cjs',['restore']);
      await desktopCase('Windows batch ZIP download','zip-profile','qa-v12-native-download.cjs',[root]);
      await desktopCase('Windows vector PDF','pdf-profile','qa-export13.cjs',[root]);
      await run('Windows Agent consent and inbox','qa-native-workbench.cjs',[exe,path.join(root,'svg-inbox.cjs'),'--receiver-only'],env);
    }
    if(selected('--native-picker')){
      await run('Windows full native file/picker','qa-native-workbench.cjs',[exe,path.join(root,'svg-inbox.cjs')],env);
    }else{
      console.log('Not run: Windows full native picker (interactive; use --native-picker on a desktop with the standard Windows dialog).');
    }
    fs.writeFileSync(path.join(dir,'results.json'),JSON.stringify(results,null,2));
    const passed=results.filter(r=>r.ok).length;
    console.log('\n'+passed+'/'+results.length+' selected checks passed. Report: '+path.join(dir,'results.json'));
    if(passed!==results.length)process.exitCode=1;
  }catch(e){console.error(e);process.exitCode=1;}
}
main().catch(e=>{console.error(e);process.exitCode=1});
