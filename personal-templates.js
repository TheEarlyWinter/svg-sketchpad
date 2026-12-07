(() => {
 const PREFIX='sketch.personalTemplate.v1.', LIMIT=6, MAX=256*1024;
 const e=id=>$('personal-'+id), dialog=e('dialog'), list=e('list'), form=e('form'), name=e('name'), error=e('error'), status=e('status');
 let active=null, url=null, snapshot=null, deleting=false, pendingImport=null, renameId=null, readSeq=0;
 const validId=id=>/^[0-9a-f]{32}$/.test(id);
 const title=s=>cleanLayerName(s);
 const filename=s=>(title(s).replace(/[<>:"/\\|?*]/g,'-').replace(/^[ .]+|[ .]+$/g,'')||'图稿')+'-模板.svg';
 function entries(){
  const storage=window.localStorage, rows=[], keys=[];
  for(let i=0;i<storage.length;i++){const k=storage.key(i);if(k?.startsWith(PREFIX)&&validId(k.slice(PREFIX.length)))keys.push(k);}
  for(const key of keys){
   const raw=storage.getItem(key);
   if(!raw||raw.length>MAX*2+4096)continue;
   try{
    const r=JSON.parse(raw);
    if(r?.v===1&&r.id===key.slice(PREFIX.length)&&typeof r.name==='string'&&title(r.name)&&typeof r.svg==='string'&&r.svg.length<=MAX&&Number.isFinite(r.created)){
     rows.push({id:r.id,name:title(r.name),svg:r.svg,created:r.created});
    }
   }catch{}
  }
  return {rows:rows.sort((a,b)=>b.created-a.created||a.id.localeCompare(b.id)),damaged:keys.length-rows.length};
 }
 const err=e=>e?.name==='QuotaExceededError'?'本机空间不足，未覆盖任何模板。可以先导出 SVG 备份。':'无法访问本机模板，画布没有改动。';
 function dropPreview(){
  e('preview').removeAttribute('src');
  if(url){URL.revokeObjectURL(url);url=null;}
 }
 function clearImport(){
  readSeq++;pendingImport=null;renameId=null;
  e('import-warning').hidden=true;e('import-confirm').checked=false;
  e('import-preview').hidden=true;e('import-preview').removeAttribute('src');e('import-info').textContent='';
  e('save').disabled=false;e('save').textContent='保存到本机';
 }
 function beginForm(value,buttonLabel){
  error.textContent='';e('detail').hidden=true;form.hidden=false;dropPreview();showDelete(false);
  name.value=value||'';e('save').textContent=buttonLabel;name.focus();name.select();
 }
 function showDelete(on){
  deleting=on;e('delete-check').hidden=!on;e('delete').hidden=on;
  if(on)e('delete-cancel').focus();
 }
 function focusEntry(){
  [...list.children].find(b=>b.dataset.templateId===active?.id)?.focus();
 }
 function choose(r){
  clearImport();dropPreview();showDelete(false);active=r;snapshot=null;form.hidden=true;
  for(const b of list.children)b.setAttribute('aria-pressed',String(b.dataset.templateId===r.id));
  e('detail').hidden=false; e('preview-label').textContent=r.name; e('consent').checked=false;error.textContent='';
  try{
   const out=cleaned(r.svg);
   if(out.stripped)throw Error();
   snapshot={out,svg:r.svg};
   url=URL.createObjectURL(new Blob([xml.serializeToString(out.r)],{type:'image/svg+xml;charset=utf-8'}));
   e('preview').src=url;
  }catch{error.textContent='这份模板无法安全打开；当前画布没有改动。';}
  dirty();
 }
 function dirty(){
  const changed=!!globalThis.sketchHasUnsaved?.();
  e('warning').hidden=!changed;
  e('open').disabled=!snapshot||(changed&&!e('consent').checked);
  e('backup').disabled=!snapshot;
  return changed;
 }
 function redraw(want=null){
  clearImport();dropPreview();active=null;snapshot=null;list.replaceChildren();form.hidden=true;e('detail').hidden=true;showDelete(false);
  try{
   const {rows,damaged}=entries();
   status.textContent=rows.length?rows.length+' / '+LIMIT+' 份本机模板'+(damaged?'；另有无法读取的记录。':''):'还没有可用模板。可以把当前画布保存下来。';
   for(const r of rows){
    const b=document.createElement('button');b.type='button';b.className='personal-item';b.textContent=r.name;b.title=r.name;
    b.dataset.templateId=r.id;b.setAttribute('aria-pressed','false');b.onclick=()=>choose(r);list.append(b);
   }
   const r=rows.find(x=>x.id===want)||rows[0];if(r)choose(r);
  }catch(ex){error.textContent=err(ex);}
 }
 e('launcher').onclick=()=>{error.textContent='';redraw();dialog.showModal();e('new').focus();};
 e('new').onclick=()=>{clearImport();beginForm(title(stem()),'保存到本机');};
 e('rename').onclick=()=>{if(!active)return;clearImport();renameId=active.id;beginForm(active.name,'保存名称');};
 e('import').onclick=()=>{e('file').value='';e('file').click();};
 e('file').onchange=async()=>{
  const file=e('file').files[0];if(!file||!dialog.open)return;
  const previous=active?.id;
  redraw(previous);error.textContent='';
  const seq=++readSeq;
  try{
   if(file.size>svgLimit)throw Error('要导入的 SVG 大于 4 MiB。');
   const raw=await file.text();
   if(seq!==readSeq||!dialog.open)return;
   const out=cleaned(raw);
   const svg=xml.serializeToString(out.r);
   if(svg.length>MAX)throw Error('这张图太大，无法存为本机模板。原文件、画布和模板都没改动。');
   clearImport();pendingImport={svg,needsConsent:out.stripped>0};
   beginForm(title(file.name.replace(/(?:-模板)?.svg$/i,'')),'导入到我的模板');
   url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));
   e('import-preview').src=url;e('import-preview').hidden=false;
   e('import-info').textContent='仅保存到模板库，不会打开或替换当前画布。';
   if(out.stripped){
    const details=[...new Set(out.issues.filter(it=>it.kind!=='info').map(it=>it.name))].slice(0,4).join('、');
    e('import-info').textContent='有 '+out.stripped+' 处内容无法保留'+(details?'（例如 '+details+'）':'')+'。下方为静态副本预览，源文件不改动。';
    e('import-warning').hidden=false;e('save').disabled=true;
   }
  }catch(ex){if(seq===readSeq&&dialog.open)error.textContent=ex.message||'无法读取 SVG。';}
 };
 e('import-confirm').onchange=()=>{e('save').disabled=!!pendingImport?.needsConsent&&!e('import-confirm').checked;};
 e('save-cancel').onclick=()=>{error.textContent='';redraw(active?.id);e('new').focus()};
 form.onsubmit=event=>{
  event.preventDefault();if(form.hidden)return;
  const n=title(name.value);
  if(!n){error.textContent='请输入模板名称。';name.focus();return;}
  if(pendingImport?.needsConsent&&!e('import-confirm').checked)return;
  const svg=renameId?null:pendingImport?.svg??current();
  if(svg&&svg.length>MAX){error.textContent='这张图太大，无法存为本机模板。请导出 SVG，当作可反复打开的底稿。';return;}
  try{
   const {rows,damaged}=entries();
   if(!renameId&&rows.length+damaged>=LIMIT){error.textContent='本机最多可以保存 6 份模板。请先备份并删除一份不常用的模板。';return;}
   if(rows.some(r=>r.id!==renameId&&r.name.normalize('NFKC').toLowerCase()===n.normalize('NFKC').toLowerCase())){error.textContent='已有同名模板，请换一个名字。旧模板不会被覆盖。';name.focus();return;}
   const target=renameId?rows.find(r=>r.id===renameId):null;
   if(renameId&&!target){error.textContent='这份模板已不存在，未创建新模板。';return;}
   const id=renameId||Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
   const data=target?{v:1,...target,name:n}:{v:1,id,name:n,svg,created:Date.now()};
   const verb=target?'已改名为':pendingImport?'已导入':'已保存';
   window.localStorage.setItem(PREFIX+id,JSON.stringify(data));
   error.textContent='';redraw(id);focusEntry();status.textContent=verb+'「'+n+'」。当前图稿没动。';
  }catch(ex){error.textContent=err(ex);}
 };
 e('consent').onchange=dirty;
 e('open').onclick=()=>{
  if(!active||!snapshot)return;
  if(dirty()&&!e('consent').checked)return;
  if(globalThis.sketchDraftBeforeSwitch?.()===false){error.textContent='当前画布的草稿未能保存。请先返回画布，导出 SVG 再打开副本。';return;}
  try{
   const {out,svg}=snapshot, label=active.name;
   install(svg,filename(label).replace(/-模板\.svg$/,'-副本.svg'),false,out);
   globalThis.sketchDraftChanged?.();dialog.close();notify('已打开「'+label+'」的副本。原模板不会跟着修改。');
  }catch{error.textContent='未能打开模板副本。';}
 };
 e('backup').onclick=()=>{
  if(!snapshot||!active)return;
  save(new Blob([snapshot.svg],{type:'image/svg+xml;charset=utf-8'}),'svg',filename(active.name));
  status.textContent='已生成模板 SVG 备份。';
 };
 e('delete').onclick=()=>{if(active){error.textContent='';showDelete(true);}};
 e('delete-cancel').onclick=()=>{showDelete(false);e('delete').focus()};
 e('delete-confirm').onclick=()=>{
  if(!active||!deleting)return;
  try{window.localStorage.removeItem(PREFIX+active.id);redraw();e('new').focus();status.textContent='已删除这份模板，当前画布和已导出的文件不受影响。';}
  catch(ex){error.textContent=err(ex);}
 };
 e('close').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{if(dialog.open)return;clearImport();dropPreview();active=null;snapshot=null;list.replaceChildren();});
})();


