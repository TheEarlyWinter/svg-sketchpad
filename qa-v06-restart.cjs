const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
(async()=>{const mode=process.argv[2];const browser=await chromium.connectOverCDP(process.env.SKETCH_CDP||'http://127.0.0.1:49663');const page=browser.contexts()[0].pages()[0];const stage=page.locator('#stage > svg');
 if(mode==='write'){
  await stage.locator('#标题').waitFor();await page.getByRole('button',{name:'标题',exact:true}).click();const box=page.getByRole('textbox',{name:'文字',exact:true});await box.fill('重开程序后还能找回');await box.press('Tab');
  if(await page.locator('#b14-advanced').count()){await require('./test-ui.cjs').clickLauncher(page,'drafts');await page.locator('#drafts-dialog .draft-restore').first().waitFor();}else await page.waitForTimeout(1100);console.log('PASS: native draft recorded before process close');
 }else{
  assert.notEqual(await stage.locator('#标题').textContent(),'重开程序后还能找回');
  const d=page.locator('#drafts-dialog');if(!await d.evaluate(n=>n.open)){if(await page.locator('#b14-advanced').count())await require('./test-ui.cjs').clickLauncher(page,'drafts');else await page.locator('#drafts').click();}
  await page.screenshot({path:require('node:path').join(require('node:os').tmpdir(),'svg-sketchpad-v06-drafts.png')}); await page.locator('.draft-restore').first().click();
  const confirm=page.locator('#drafts-confirm');if(await confirm.isVisible()&&await confirm.isEnabled())await confirm.click();
  await page.waitForFunction(()=>document.querySelector('#stage svg #标题')?.textContent==='重开程序后还能找回');
  console.log('PASS: native draft still available after separate process relaunch and explicit restore');
 }
})().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)});
