const {clickLauncher} = require('./test-ui.cjs');
const {chromium}=require('playwright-core'),a=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
(async()=>{
 const endpoint=process.env.SKETCH_CDP;if(!endpoint)throw Error('Native WebView required');
 const b=await chromium.connectOverCDP(endpoint);
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'svg-native-download-'));
 try{
  const c=await b.newBrowserCDPSession();
  await c.send('Browser.setDownloadBehavior',{behavior:'allowAndName',downloadPath:dir,eventsEnabled:true});
  const p=b.contexts()[0].pages()[0];await p.reload();
  await clickLauncher(p, 'science-batch');
  await p.locator('#sb-files-mode').click();
  await p.locator('#sb-term').check(); await p.locator('#sb-from').fill('sample position'); await p.locator('#sb-to').fill('sample coordinate');
  await p.locator('#sb-files').setInputFiles([1,2,3,4,5].map(i=>path.join(process.argv[2],'fixtures','mpl-v12-'+i+'.svg')));
  await p.locator('#sb-preview').click();await p.waitForFunction(()=>document.querySelector('#sb-commit').textContent.includes('5 份'));
  const completed=new Promise((resolve,reject)=>{
    let guid;const timeout=setTimeout(()=>reject(Error('Native ZIP download did not complete')),9000);
    c.on('Browser.downloadWillBegin',x=>{if(x.suggestedFilename.endsWith('.zip'))guid=x.guid;});
    c.on('Browser.downloadProgress',x=>{if(x.guid!==guid)return;if(x.state==='completed'||x.state==='canceled'){clearTimeout(timeout);if(x.state==='completed')resolve(x.filePath||path.join(dir,guid));else reject(Error('Native ZIP download canceled'));}});
  });
  await p.locator('#sb-commit').click();
  const f=await completed, data=await fs.readFile(f);
  const footer=data.length-22;a.equal(data.readUInt32LE(0),0x04034b50);
  a.equal(data.readUInt32LE(footer),0x06054b50);a.equal(data.readUInt16LE(footer+10),5);
  a.equal((data.toString().match(/>sample coordinate</g)||[]).length,5);
  console.log('Native Windows downloaded ZIP with 5 Matplotlib SVG copies:',data.length,'bytes');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
