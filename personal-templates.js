(() => {
 const storage=globalThis.sketchLibrary,LIMIT=storage.limits.template,MAX=storage.FILE_MAX;
 const e=id=>$('personal-'+id), dialog=e('dialog'), list=e('list'), form=e('form'), name=e('name'), error=e('error'), status=e('status');
 let active=null,url=null,snapshot=null,deleting=false,pendingImport=null,renameId=null,readSeq=0,viewSeq=0,operations=0,committing=false;
 const title=s=>cleanLayerName(s);
 const filename=s=>(title(s).replace(/[<>:"/\\|?*]/g,'-').replace(/^[ .]+|[ .]+$/g,'')||'图稿')+'-模板.svg';
 e('help').textContent='模板保存在本机 IndexedDB，最多 24 份，每份最多 4 MiB；打开的是可编辑副本。重要图稿请导出 SVG 备份。';
 const err=e=>e?.name==='LibraryError'?e.message:e?.name==='QuotaExceededError'?'本机空间不足，此次未保存，旧模板未覆盖。请导出 SVG 备份。':'无法访问本机 IndexedDB，画布和已有模板没有改动。请先导出 SVG。';
 async function busy(work){operations++;dialog.setAttribute('aria-busy','true');try{return await work();}finally{operations--;dialog.setAttribute('aria-busy',String(!!operations));}}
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
 async function choose(r){
  const seq=++viewSeq;
  clearImport();dropPreview();showDelete(false);active=r;snapshot=null;form.hidden=true;
  for(const b of list.children)b.setAttribute('aria-pressed',String(b.dataset.templateId===r.id));
  e('detail').hidden=false;e('preview-label').textContent=r.name;e('consent').checked=false;error.textContent='';
  e('delete').disabled=!!r.readOnly;e('rename').disabled=!!r.broken||!!r.readOnly;dirty();
  return busy(async()=>{
   try{
    const row=await storage.get('template',r.id);if(seq!==viewSeq)return;
    if(!row||row.broken)throw Error();
    const out=cleaned(row.svg);if(out.stripped)throw Error();
    snapshot={out,svg:row.svg};active=row;
    url=URL.createObjectURL(new Blob([xml.serializeToString(out.r)],{type:'image/svg+xml;charset=utf-8'}));e('preview').src=url;
   }catch{if(seq===viewSeq)error.textContent='这份模板无法安全打开；当前画布没有改动。';}
   if(seq===viewSeq)dirty();
  });
 }
 function dirty(){
  const changed=!!globalThis.sketchHasUnsaved?.();
  e('warning').hidden=!changed;
  e('open').disabled=!snapshot||(changed&&!e('consent').checked);
  e('backup').disabled=!snapshot;
  return changed;
 }
 async function redraw(want=null){
  const seq=++viewSeq;
  clearImport();dropPreview();active=null;snapshot=null;list.replaceChildren();form.hidden=true;e('detail').hidden=true;showDelete(false);
  status.textContent='正在读取本机模板…';
  return busy(async()=>{
    try{
      const {rows,warning}=await storage.list('template');if(seq!==viewSeq)return false;
      status.textContent=(rows.length?rows.length+' / '+LIMIT+' 份本机模板。':'还没有模板，可以把当前画布存为模板。')+warning;
      for(const r of rows){
        const b=document.createElement('button');b.type='button';b.className='personal-item';b.textContent=r.name;b.title=r.name;
        b.dataset.templateId=r.id;b.setAttribute('aria-pressed','false');b.onclick=()=>{if(!committing)choose(r);};list.append(b);
      }
      const r=rows.find(x=>x.id===want)||rows[0];if(r)await choose(r);return true;
    }catch(ex){if(seq===viewSeq)error.textContent=err(ex);return false;}
  });
 }
 e('launcher').onclick=()=>{error.textContent='';dialog.showModal();redraw();e('new').focus();};
 e('new').onclick=()=>{if(committing)return;++viewSeq;clearImport();beginForm(title(stem()),'保存到本机');};
 e('rename').onclick=()=>{if(!active||committing)return;++viewSeq;clearImport();renameId=active.id;beginForm(active.name,'保存名称');};
 e('import').onclick=()=>{if(committing)return;e('file').value='';e('file').click();};
 e('file').onchange=async()=>{
  const file=e('file').files[0];if(!file||!dialog.open)return;
  ++viewSeq;clearImport();dropPreview();showDelete(false);form.hidden=true;e('detail').hidden=true;error.textContent='';
  const seq=++readSeq;
  try{
   if(file.size>svgLimit)throw Error('要导入的 SVG 大于 4 MiB。');
   const raw=await file.text();
   if(seq!==readSeq||!dialog.open)return;
   const out=cleaned(raw);
   const svg=xml.serializeToString(out.r);
   if(storage.byteSize(svg)>MAX)throw Error('这张图太大，无法存为本机模板。原文件、画布和模板都没改动。');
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
 form.onsubmit=async event=>{
  event.preventDefault();if(form.hidden||committing)return;
  const n=title(name.value);if(!n){error.textContent='请输入模板名称。';name.focus();return;}
  if(pendingImport?.needsConsent&&!e('import-confirm').checked)return;
  const svg=renameId?null:pendingImport?.svg??current();
  if(svg&&storage.byteSize(svg)>MAX){error.textContent='这张图超过 4 MiB，无法存为本机模板；请导出 SVG 备份。';return;}
  const draft={id:renameId,rev:active?.rev,svg,name:n},verb=renameId?'已改名为':pendingImport?'已导入':'已保存';
  const ticket=viewSeq;committing=true;e('save').disabled=true;
  await busy(async()=>{try{
    const r=await storage.putTemplate(draft);
    if(!dialog.open||viewSeq!==ticket)return;
    error.textContent='';await redraw(r.id);focusEntry();status.textContent=verb+'「'+n+'」。当前图稿没动。';
  }catch(ex){if(dialog.open&&viewSeq===ticket){error.textContent=err(ex);if(/同名/.test(error.textContent))name.focus();}}
  finally{committing=false;e('save').disabled=!!pendingImport?.needsConsent&&!e('import-confirm').checked;}});
 };
 e('consent').onchange=dirty;
 e('open').onclick=async()=>{
  if(!active||!snapshot||(dirty()&&!e('consent').checked))return;
  const candidate=snapshot,label=active.name,seq=viewSeq;e('open').disabled=true;
  await busy(async()=>{try{
   if(await globalThis.sketchDraftBeforeSwitch?.()===false){error.textContent='当前画布的草稿尚未保存。请先导出 SVG，或在本机草稿中重试后再打开副本。';return;}
   if(!dialog.open||viewSeq!==seq||(dirty()&&!e('consent').checked))return;
   install(candidate.svg,filename(label).replace(/-模板\.svg$/,'-副本.svg'),false,candidate.out);
   globalThis.sketchDraftChanged?.();dialog.close();notify('已打开「'+label+'」的副本。原模板不会跟着修改。');
  }catch{error.textContent='未能打开模板副本。';}finally{if(dialog.open&&seq===viewSeq)dirty();}});
 };
 e('backup').onclick=()=>{
  if(!snapshot||!active)return;
  save(new Blob([snapshot.svg],{type:'image/svg+xml;charset=utf-8'}),'svg',filename(active.name));
  status.textContent='已生成模板 SVG 备份。';
 };
 e('delete').onclick=()=>{if(active){error.textContent='';showDelete(true);}};
 e('delete-cancel').onclick=()=>{showDelete(false);e('delete').focus()};
 e('delete-confirm').onclick=async()=>{
  if(!active||!deleting||committing)return;
  const id=active.id,rev=active.rev,ticket=viewSeq;
  committing=true;e('delete-confirm').disabled=true;
  await busy(async()=>{try{
   await storage.remove('template',id,rev);if(!dialog.open||viewSeq!==ticket)return;
   await redraw();e('new').focus();status.textContent='已删除这份模板；当前画布及已导出的文件不受影响。';
  }catch(ex){if(dialog.open&&viewSeq===ticket)error.textContent=err(ex);}
   finally{committing=false;e('delete-confirm').disabled=false;}
  });
 };
 e('close').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{if(dialog.open)return;++viewSeq;clearImport();dropPreview();active=null;snapshot=null;list.replaceChildren();});
 storage.onChange(kind=>{if(kind!=='template'||!dialog.open)return;if(form.hidden&&!deleting&&!committing)redraw(active?.id);else status.textContent='另一窗口已更改模板。保存或删除时会核对最新记录。';});
})();
