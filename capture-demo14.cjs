const {chromium}=require('playwright-core'),path=require('node:path'),os=require('node:os'),fs=require('node:fs/promises'),{pathToFileURL}=require('node:url');
(async()=>{const dir=process.argv[2],out=process.argv[3],b=await chromium.launch({channel:'msedge',headless:true});try{
 const p=await b.newPage({viewport:{width:1260,height:880}});p.setDefaultTimeout(5000);
 await p.goto(pathToFileURL(path.join(dir,'index.html')).href);
 const shot=n=>p.screenshot({path:path.join(out,'demo-'+n+'.png')});
 await p.locator('#templates').click();await p.waitForFunction(()=>document.querySelector('#template-preview').naturalWidth>0);await shot(1);
 await p.locator('#template-grow-plus').click();await p.locator('[data-template-field="step4"]').fill('记录并复核');await p.locator('[data-template-field="detail4"]').fill('对照空白样品并归档数据');
 await p.locator('#template-preview').scrollIntoViewIfNeeded();await p.waitForFunction(()=>document.querySelector('#template-preview').naturalWidth>0);await shot(2);
 await p.locator('#template-create').click();await p.locator('#templates-dialog').waitFor({state:'hidden'});
 await p.locator('#vp-fit').click();await shot(3);
 const last=p.locator('#stage>svg #flow-card4-box');const box=await last.boundingBox();const x=Math.round(box.x+box.width*.45),y=Math.round(box.y+box.height*.32);
 if(box.width>30&&y<840){await p.mouse.move(x,y);await p.mouse.wheel(0,-175);await p.waitForFunction(()=>document.querySelector('#vp-level').value!=='100%');}
 await shot(4);
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
