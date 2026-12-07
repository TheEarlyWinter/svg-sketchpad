/* Actual Windows dialog + native IPC regression using a throwaway profile. */
'use strict';
const {chromium}=require('playwright-core'), a=require('node:assert/strict'), path=require('node:path'), fs=require('node:fs'),
      os=require('node:os'), net=require('node:net'), {spawn}=require('node:child_process'), {setTimeout:sleep}=require('node:timers/promises');

const driver=String.raw`param([int]$AppPid,[string]$Title,[string]$Mode,[string]$Arg)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$AE=[System.Windows.Automation.AutomationElement]
$PC=[System.Windows.Automation.PropertyCondition]
$TS=[System.Windows.Automation.TreeScope]
$findProcess = $PC::new($AE::ProcessIdProperty,$AppPid)
$findName = $PC::new($AE::NameProperty,$Title)
$both=[System.Windows.Automation.AndCondition]::new($findProcess,$findName)
$win=$null
for($i=0;$i-lt 65;$i++){
 try {
  $win=$AE::RootElement.FindFirst($TS::Children,$both)
  if(!$win){$win=$AE::RootElement.FindFirst($TS::Descendants,$both)}
  if($win){break}
 }catch{}
 Start-Sleep -Milliseconds 150
}
if(!$win){throw "Native window didn't surface: $Title (process $AppPid)"}
$button=$PC::new($AE::ControlTypeProperty,[System.Windows.Automation.ControlType]::Button)
$edit=$PC::new($AE::ControlTypeProperty,[System.Windows.Automation.ControlType]::Edit)
$valuePattern=[System.Windows.Automation.ValuePattern]::Pattern
$invokePattern=[System.Windows.Automation.InvokePattern]::Pattern
if($Mode-eq 'answer'){
 $target=$win.FindFirst($TS::Descendants,[System.Windows.Automation.AndCondition]::new($button,$PC::new($AE::NameProperty,$Arg)))
 if($target){$target.GetCurrentPattern($invokePattern).Invoke()}
 else{
  # UI Automation can hide TaskDialog button providers in a hidden QA process.
  # Send its documented click message to the exact, already PID-gated HWND.
  Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class SketchQAModal { [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h,uint m,IntPtr w,IntPtr l); }'
  $id=if($Arg-eq '取消'){100}else{101}
  if($win.Current.ClassName-ne '#32770' -or !$win.Current.NativeWindowHandle){throw "Native confirmation window could not be verified"}
  if(![SketchQAModal]::PostMessage([IntPtr]$win.Current.NativeWindowHandle,1126,[IntPtr]$id,[IntPtr]::Zero)){throw 'TaskDialog click failed'}
 }
 exit 0
}
$edits=$win.FindAll($TS::Descendants,$edit)
$box=$null
foreach($el in $edits){
 if($el.Current.AutomationId -eq '1001'){$box=$el;break}
}
if(!$box){
 foreach($el in $edits){if($el.Current.Name -match 'File name|Folder name|文件名|文件夹'){$box=$el;break}}
}
if(!$box){
 $info=$edits|ForEach-Object {($_.Current.Name+':'+$_.Current.AutomationId)}
 throw "Native picker filename field not found ($Title, $info)"
}
$box.SetFocus()
$box.GetCurrentPattern($valuePattern).SetValue($Arg)
$ok=$win.FindFirst($TS::Descendants,[System.Windows.Automation.AndCondition]::new($button,$PC::new($AE::AutomationIdProperty,'1')))
if(!$ok){
 $names=$win.FindAll($TS::Descendants,$button)
 foreach($el in $names){if($el.Current.Name -match '^(Save|Open|Select [Ff]older|保存|打开|选择文件夹)'){$ok=$el;break}}
}
if(!$ok){throw "Native picker confirmation button not found ($Title)"}
$ok.GetCurrentPattern($invokePattern).Invoke()
`;

function svg(text){return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 70"><rect width="90" height="70" fill="#cac"/><text id="fixture-text" x="5" y="20">'+text+'</text></svg>';}
function status(c){return new Promise((yes,no)=>{let out='';c.stdout?.on('data',x=>out+=x);c.stderr?.on('data',x=>out+=x);c.once('error',no);c.once('exit',code=>code===0?yes(out):no(Error('process '+code+': '+out)));});}
const eq=(name,value)=>a.equal(fs.readFileSync(name,'utf8'),value);
(async()=>{
 if(process.platform!=='win32'){console.log('SKIP: Windows native picker regression');return;}
 const exe=path.resolve(process.argv[2]||'SVG-Sketchpad-v15-Preview.exe');
 const helper=path.resolve(process.argv[3]||path.join(__dirname,'svg-inbox.cjs'));
 const agentOnly=process.argv.includes('--receiver-only');
 const t=fs.mkdtempSync(path.join(os.tmpdir(),'svg-native14-'));
 const f=path.join(t,'original.svg'),copy=path.join(t,'copy.svg'),assets=path.join(t,'fixtures'),script=path.join(t,'drive-dialog.ps1');
 fs.mkdirSync(assets);fs.writeFileSync(path.join(assets,'template-0.svg'),svg('folder-template'));
 fs.writeFileSync(f,svg('initial-source'));fs.writeFileSync(script,'\ufeff'+driver);
 const listener=net.createServer();await new Promise(ok=>listener.listen(0,'127.0.0.1',ok));const port=listener.address().port;await new Promise(ok=>listener.close(ok));
 const exeProc=spawn(exe,[],{windowsHide:true,stdio:'ignore',env:{...process.env,
   WEBVIEW2_USER_DATA_FOLDER:path.join(t,'WebView2'),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port='+port}});
 let browser,p;
 const dialogs=(title,mode,arg)=>status(spawn('powershell.exe',['-NoLogo','-NoProfile','-File',script,String(exeProc.pid),title,mode,arg],{windowsHide:true}));
 const q=k=>p.locator('#native-'+k), stop=()=>q('dialog').getAttribute('aria-busy').then(v=>v!=='true');
 const settled=async()=>{for(let i=0;i<120;i++){if(await stop())return;await sleep(100)}throw Error('Native workbench busy');};
 const shown=(loc,v=true)=>loc.waitFor({state:v?'visible':'hidden',timeout:10000});
 const guard=(name,msg)=>p.waitForFunction(({name,msg})=>document.querySelector('#native-'+name)?.textContent.includes(msg),{name,msg});
 const poll=async(check)=>{for(let i=0;i<80;i++){if(check())return;await sleep(100)}throw Error('Expected filesystem change not found');};
 try{
  for(let tries=0;tries<100;tries++){await sleep(120);try{await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();break;}catch(e){if(tries===99)throw e;}}
  browser=await chromium.connectOverCDP('http://127.0.0.1:'+port);p=browser.contexts()[0].pages().find(p=>p.url().startsWith('http://mygo.localhost/'))||browser.contexts()[0].pages()[0];p.setDefaultTimeout(12000);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await q('file-launcher').waitFor();a.equal(await p.evaluate(()=>mygo.call('SketchWorkbench.ReceiveStatus')),null);
  if(!agentOnly){await q('file-launcher').click();
  await Promise.all([q('open').click(),dialogs('打开并关联 SVG','pick',f)]);
  await shown(q('preview'));await settled();a.equal(await p.locator('#stage #fixture-text').count(),0);
  await q('use').click();await shown(q('dialog'),false);
  a.equal(await p.locator('#stage #fixture-text').textContent(),'initial-source');
  const change=async s=>{await p.locator('#layers [data-layer-id="fixture-text"]').click();const input=p.getByRole('textbox',{name:'文字',exact:true});await input.fill(s);await input.press('Tab');};
  await change('cancelled');await Promise.all([p.keyboard.press('Control+s'),dialogs('确认覆盖 SVG','answer','取消')]);
  await settled();eq(f,svg('initial-source'));
  await change('first-native-save');await Promise.all([p.keyboard.press('Control+s'),dialogs('确认覆盖 SVG','answer','覆盖这一个 SVG')]);
  await poll(()=>fs.readFileSync(f,'utf8').includes('first-native-save'));await settled();a.equal(await p.evaluate(()=>sketchHasUnsaved()),false);
  await change('second-native-save');await p.keyboard.press('Control+s');
  await poll(()=>fs.readFileSync(f,'utf8').includes('second-native-save'));await settled();
  fs.writeFileSync(f,svg('external-replacement'));await change('must-not-clobber');await p.keyboard.press('Control+s');await guard('status','外部修改');eq(f,svg('external-replacement'));
  await Promise.all([p.keyboard.press('Control+Shift+s'),dialogs('另存 SVG','pick',copy)]);
  await poll(()=>fs.existsSync(copy)&&fs.readFileSync(copy,'utf8').includes('must-not-clobber'));await settled();eq(f,svg('external-replacement'));
  await q('file-launcher').click();await q('tab-folder').click();
  await Promise.all([q('folder-pick').click(),dialogs('选择 SVG 模板文件夹','pick',assets)]);
  await q('folder-items').getByRole('button',{name:'template-0.svg'}).waitFor();await settled();
  await q('folder-name').fill('真实的目录副本');await q('folder-add').click();await guard('status','已创建');
  a.match(fs.readFileSync(path.join(assets,'真实的目录副本.svg'),'utf8'),/must-not-clobber/);
  await q('folder-add').click();await guard('status','未覆盖');eq(path.join(assets,'template-0.svg'),svg('folder-template'));
  await q('folder-items').getByRole('button',{name:'template-0.svg'}).click();await shown(q('preview'));
  await q('use').click();await shown(q('dialog'),false);
  a.equal(await p.locator('#stage #fixture-text').textContent(),'folder-template');
  }
  const beforeAgent=await p.locator('#stage svg').evaluate(e=>e.outerHTML);
  await q('file-launcher').click();await guard('context','未关联');
  await q('tab-agent').click();
  await Promise.all([q('agent-start').click(),dialogs('开启本轮本机接收','answer','开启本轮接收')]);
  await shown(q('agent-settings'));await settled();
  a.equal(await q('agent-wake').isChecked(),false);await q('agent-wake').check();await guard('status','尝试唤醒');a.equal(await p.evaluate(async()=>!!(await mygo.call('SketchWorkbench.ReceiveStatus'))?.wake),true);
  const endpoint=await q('agent-url').inputValue(),token=await q('agent-token').inputValue();
  a.match(endpoint,/^http:\/\/127\.0\.0\.1:\d+\/v1\/svg$/);a.match(token,/^[a-f0-9]{64}$/);
  const send=path.join(t,'agent-fixture.svg');fs.writeFileSync(send,svg('incoming-agent'));
  const handed=await status(spawn(process.execPath,[helper,send],{windowsHide:true,env:{...process.env,SKETCHPAD_RECEIVE_URL:endpoint,SKETCHPAD_RECEIVE_TOKEN:token}}));a.match(handed,/Queued for manual review/);
  const queued=q('agent-items').getByRole('button',{name:'agent-fixture.svg'});await queued.waitFor();
  a.equal(await p.locator('#stage svg').evaluate(e=>e.outerHTML),beforeAgent);
  await queued.click();await shown(q('preview'));a.equal(await p.locator('#stage svg').evaluate(e=>e.outerHTML),beforeAgent);
  await q('use').click();await shown(q('dialog'),false);a.equal(await p.locator('#stage #fixture-text').textContent(),'incoming-agent');
  await q('file-launcher').click();await guard('context','未关联');await q('tab-agent').click();await q('agent-stop').click();await shown(q('agent-settings'),false);
  a.equal(await p.evaluate(()=>mygo.call('SketchWorkbench.ReceiveStatus')),null);
  eq(f,svg(agentOnly?'initial-source':'external-replacement'));a.deepEqual(errors,[]);
  console.log(agentOnly?'PASS Windows desktop: started from disabled; native consent, authenticated CLI queue/manual review and stop.':'PASS Windows desktop: picker, rejected first overwrite, real same-path Ctrl+S and external change check, Save As, folder gallery, start disabled, one-shot Agent queue/manual review and stop.');
 }finally{
   if(browser)await browser.close().catch(()=>{});
   if(exeProc.exitCode===null){exeProc.kill();}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});