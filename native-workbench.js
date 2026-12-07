/* Native workbench: OS-chosen capabilities and explicit preview. No network from the page. */
;(()=>{
 'use strict';
 if(typeof globalThis.mygo?.call!=='function')return;
 const ipc=(method,...args)=>globalThis.mygo.call('SketchWorkbench.'+method,...args);
 const format=e=>typeof e==='string'?e:e?.message||'本机操作失败。';
 const button=(id,text)=>{const el=document.createElement('button');el.id=id;el.type='button';el.textContent=text;return el;};
 const op=button('native-file-launcher','本机文件');
 op.setAttribute('aria-haspopup','dialog');op.setAttribute('aria-controls','native-dialog');op.title='关联 SVG 原文件、选择模板和图标文件夹，或接收本机 Agent 图稿';
 const d=document.createElement('dialog');d.id='native-dialog';d.setAttribute('aria-labelledby','native-heading');
 d.innerHTML='<h2 id="native-heading">本机文件</h2>'+
 '<div class="native-actions" id="native-tabs" aria-label="本机工作台">'+
 '<button type="button" id="native-tab-file" data-native-tab="file">打开和保存</button><button type="button" id="native-tab-folder" data-native-tab="folder">本机文件夹</button><button type="button" id="native-tab-agent" data-native-tab="agent">Agent 待审</button></div>'+
 '<section id="native-pane-file" aria-label="打开和保存"><p id="native-context">当前画布未关联保存路径。</p>'+
 '<p>用系统文件选择器关联 SVG。首次覆盖已有文件会再次确认；如磁盘内容在外部改变，本次不会覆盖。普通导入和 Agent 来稿没有原文件写入权限。</p>'+
 '<div class="native-actions"><button type="button" id="native-open">打开并关联 SVG…</button><button type="button" class="primary" id="native-save">保存到本机</button><button type="button" id="native-save-as">另存 SVG…</button></div><small>Ctrl+S 保存，Ctrl+Shift+S 另存；不会写入导出或打开之外的文件。</small>'+
 '</section><section id="native-pane-folder" aria-label="本机文件夹" hidden>'+
 '<p>只读取你选择的文件夹中的 SVG，不扫描子文件夹。文件保存在磁盘，文件夹授权仅本轮有效；「我的模板」和内置素材库仍照常使用。</p>'+
 '<div class="native-actions"><label class="native-kind">库类型<select id="native-kind"><option value="template">模板</option><option value="icon">图标 / 素材</option></select></label>'+
 '<button type="button" id="native-folder-pick">选择文件夹…</button><button type="button" id="native-folder-refresh">刷新</button><button type="button" id="native-folder-forget">断开文件夹</button></div>'+
 '<p id="native-folder-path"></p><div id="native-folder-items" class="native-items" aria-label="文件夹 SVG"></div>'+
 '<div class="native-actions"><label>新文件名 <input id="native-folder-name" maxlength="100" type="text"></label><button type="button" id="native-folder-add">保存 SVG 副本到文件夹</button></div></section>'+
 '<section id="native-pane-agent" aria-label="Agent 待审" hidden>'+
 '<p>仅接受当前电脑上的 UTF-8 SVG（单份最多 4 MiB），先放在待审列表，不会自动打开、执行或保存。重启时默认关闭。</p>'+
 '<div class="native-actions"><button type="button" id="native-agent-start">开启本轮接收…</button><button type="button" id="native-agent-stop" hidden>关闭并清空待审</button><button type="button" id="native-agent-copy" hidden>复制本轮地址和凭据</button></div>'+
 '<div id="native-agent-settings" hidden><label class="native-wake"><input type="checkbox" id="native-agent-wake">来稿进入待审时唤醒本窗口（只在本轮生效）</label><label>本机 POST 地址<input type="text" readonly id="native-agent-url"></label><label>本轮临时凭据<input type="password" readonly id="native-agent-token"></label><div class="native-actions"><button type="button" id="native-agent-reveal" aria-pressed="false">显示凭据</button></div><small>仅交给你信任的本机 Agent。发送时用 Authorization: Bearer 和 Content-Type: image/svg+xml。可用项目内的 svg-inbox.cjs。</small></div>'+
 '<div id="native-agent-items" class="native-items" aria-label="Agent 来稿"></div></section>'+
 '<section id="native-preview" hidden aria-labelledby="native-preview-label"><h3 id="native-preview-label"></h3><p id="native-preview-note"></p><img id="native-preview-image" alt="静态 SVG 预览">'+
 '<label id="native-loss-wrap" hidden><input type="checkbox" id="native-loss">确认只使用本预览中的静态内容</label>'+
 '<label id="native-unsaved-wrap" hidden><input type="checkbox" id="native-unsaved">当前画布有改动，确认切换；原文件不会改变</label>'+
 '<div class="native-actions"><button type="button" class="primary" id="native-use">打开预览副本</button><button type="button" id="native-preview-discard" hidden>从待审移除</button><button type="button" id="native-back">返回</button></div></section>'+
 '<p id="native-status" role="status"></p><footer><button type="button" id="native-close">关闭</button></footer>';
 const q=id=>d.querySelector('#native-'+id), tabs=['file','folder','agent'];
 let tab='file',binding=null,epoch=0,busy=false,folder=null,receiver=null,prep=null,previewURL='',refreshTicket=0,recvTicket=0;
 let menuReady=false;
 const oldOpenTitle=$('open')?.title||'';
 function cls(text,isError=false){
   q('status').textContent=text;q('status').classList.toggle('native-error',isError);
   if(!d.open&&text)notify(text);
 }
 function short(s,n=110){const a=String(s||'');return a.length>n?a.slice(0,n-1)+'…':a;}
 function currentPath(){
   const context=q('context');
   context.textContent=binding?'当前保存位置：'+binding.path:'当前画布未关联保存路径。';
   context.title=binding?.path||'';
   q('save').textContent=binding?'保存 SVG（Ctrl+S）':'选择位置并保存…';
 }
 function showTab(which){
   tab=which;
   for(const name of tabs){
    q('pane-'+name).hidden=name!==tab||!!prep;
    q('tab-'+name).setAttribute('aria-pressed',String(name===tab));
   }
   q('preview').hidden=!prep;
 }
 function enabled(){
   d.setAttribute('aria-busy',String(busy));
   for(const key of ['open','save','save-as','tab-file','tab-folder','tab-agent','close','kind','folder-pick','agent-start','back','agent-reveal'])q(key).disabled=busy;
   for(const key of ['folder-refresh','folder-forget','folder-add','folder-name'])q(key).disabled=busy||!folder;
   for(const key of ['agent-stop','agent-copy','agent-wake'])q(key).disabled=busy||!receiver;
   for(const b of d.querySelectorAll('[data-native-item]'))b.disabled=busy;
   q('preview-discard').disabled=busy;
   q('use').disabled=busy||!prep||(!!(prep.out?.stripped||prep.art?.stripped)&&!q('loss').checked)||(!prep.insert&&globalThis.sketchHasUnsaved?.()&&!q('unsaved').checked);
 }
 function forget(cap){if(cap)ipc('Forget',cap.token).catch(()=>{});}
 function dropPreview(release=true){
   if(release&&prep?.file)forget(prep.file);
   prep=null;if(previewURL)URL.revokeObjectURL(previewURL);previewURL='';
   q('preview-image').removeAttribute('src');q('loss').checked=false;q('unsaved').checked=false;
   showTab(tab);enabled();
 }
 globalThis.sketchNativeDocumentOpened=()=>{
   epoch++;const old=binding;binding=null;forget(old);currentPath();
   // Core install calls this only for a different document, not undo/redo.
 };
 async function perform(work){
   if(busy||!menuReady)return;
   busy=true;cls('');enabled();
   try{await work();}catch(e){cls(format(e),true);}
   finally{busy=false;enabled();}
 }
 async function saveDocument(forceNew){
   if(!root)throw Error('请先打开画布。');
   if(document.activeElement instanceof HTMLInputElement&&!d.open)document.activeElement.blur();
   globalThis.sketchSyncConnectors?.();
   const snapshot=current(),doc=epoch,chosen=forceNew||!binding;
   let target=binding;
   if(chosen)target=await ipc('PickSave',stem());
   if(!target){cls('已取消保存。');return;}
   if(doc!==epoch){if(chosen)forget(target);throw Error('画布已经切换；未执行保存。');}
   let res;
   try{res=await ipc('SaveSVG',target.token,snapshot);}
   catch(e){if(chosen)forget(target);throw e;}
   if(!res){if(chosen)forget(target);cls('已取消覆盖。原 SVG 未改变。');return;}
   if(doc===epoch){
     binding=res;snapshotAtOpen=snapshot;currentPath();
     cls('已保存到「'+res.name+'」。'+(current()!==snapshot?'保存期间有新的修改，新的修改仍未写入。':''));
   }else{forget(res);cls('已保存上一张画布的快照；当前图稿没有关联保存位置。');}
 }
 function preview(item){
   dropPreview();
   let data=null;
   try{
    const out=cleaned(item.svg);
    const art=item.insert?globalThis.sketchFragment?.prepare(item.svg):null;
    if(item.insert&&!art)throw Error('当前版本无法插入这张素材。');
    data=art?.src||xml.serializeToString(out.r);
    prep={...item,out,art,epoch};
    previewURL=URL.createObjectURL(new Blob([data],{type:'image/svg+xml;charset=utf-8'}));
    q('preview-image').src=previewURL;q('preview-label').textContent=item.name;
    const issueCount=out.stripped||art?.stripped||0;
    q('loss-wrap').hidden=!issueCount;
    q('unsaved-wrap').hidden=!!item.insert||!globalThis.sketchHasUnsaved?.();
    q('preview-note').textContent=(issueCount?'有 '+issueCount+' 项内容不受支持，将只使用静态预览。':'已通过静态导入检查。')+
      (item.file?' 打开只读取；首次 Ctrl+S 覆盖仍需确认。':item.insert?' 只追加到当前图稿，可撤销。':' 打开不关联任何磁盘文件。');
    q('use').textContent=item.insert?'插入为素材':item.file?'打开并关联':'打开预览副本';
    q('preview-discard').hidden=!item.id;
    showTab(tab);enabled();q('back').focus();
   }catch(e){if(item?.file)forget(item.file);dropPreview();throw e;}
 }
 function openMenu(which='file',kind=null){
   if(!menuReady||busy||document.querySelector('dialog[open]')&&!d.open)return;
   dropPreview();cls('');if(kind)q('kind').value=kind;showTab(which);currentPath();
   if(!d.open)d.showModal();
   if(which==='folder')refreshFolders();if(which==='agent')checkReceiver();
 }
 q('open').onclick=()=>perform(async()=>{
   const item=await ipc('PickOpen');if(!item){cls('已取消打开。');return;}
   preview({svg:item.svg,name:item.name,file:item});
 });
 q('save').onclick=()=>perform(()=>saveDocument(false));
 q('save-as').onclick=()=>perform(()=>saveDocument(true));
 q('loss').onchange=q('unsaved').onchange=enabled;
 q('back').onclick=()=>{dropPreview();cls('');};
 q('close').onclick=()=>d.close();
 d.addEventListener('cancel',e=>{if(busy||prep){e.preventDefault();if(!busy)dropPreview();}});
 d.addEventListener('close',()=>{
   if(d.open)return;
   dropPreview();q('agent-reveal').setAttribute('aria-pressed','false');q('agent-reveal').textContent='显示凭据';q('agent-token').type='password';op.focus();
 });
 for(const key of tabs)q('tab-'+key).onclick=()=>openMenu(key);
 q('use').onclick=()=>perform(async()=>{
   const item=prep;
   if(!item||item.epoch!==epoch)throw Error('画布已变化，请重新预览。');
   if((item.out.stripped||item.art?.stripped)&&!q('loss').checked)return;
   if(item.insert){
     globalThis.sketchFragment.insert(item.art,item.name.replace(/\.svg$/i,''));
   }else{
     if(globalThis.sketchHasUnsaved?.()&&!q('unsaved').checked)return;
     if(await globalThis.sketchDraftBeforeSwitch?.()===false)throw Error('当前草稿未保存，请先备份当前图稿或重试保存。');
     if(item.epoch!==epoch||item!==prep)throw Error('画布已变化，请重新预览。');
     if(item.file)await ipc('AdoptFile',item.file.token);
     install(item.svg,item.name,false,item.out);
     if(item.file){binding=item.file;currentPath();}
     else globalThis.sketchDraftChanged?.();
   }
   if(item.id)await ipc('DismissInbox',item.id).catch(()=>{});
   dropPreview(false);d.close();notify(item.insert?'已插入素材，可撤销。':item.file?'已打开并关联原 SVG。首次覆盖仍需确认。':'已打开静态副本，不会覆盖原 SVG。');
   if(item.id)checkReceiver();
 });
 q('preview-discard').onclick=()=>perform(async()=>{
   if(!prep?.id)return;
   await ipc('DismissInbox',prep.id);dropPreview();cls('已从本轮待审移除。');await checkReceiver(true);
 });
 const kind=()=>q('kind').value;
 function renderFolder(value){
   folder=value||null;q('folder-items').replaceChildren();
   q('folder-path').textContent=folder?folder.path+(folder.limited?'（只显示部分文件）':''):'未选择文件夹。';
   if(folder&&!q('folder-name').value)q('folder-name').value=stem()+(kind()==='icon'?'-素材':'-模板');
   if(folder?.files.length){
     const frag=document.createDocumentFragment();
     for(const file of folder.files){
       const b=button('',file.name), cap=folder.token, type=kind();b.removeAttribute('id');b.title=file.name+' · '+Math.ceil(file.size/1024)+' KiB';
       b.dataset.nativeItem='folder';b.onclick=()=>perform(async()=>{const svg=await ipc('FolderSVG',type,cap,file.name);preview({svg,name:file.name,insert:type==='icon'});});
       frag.append(b);
     }
     q('folder-items').append(frag);
   }else if(folder)q('folder-items').textContent='还没有 16 MiB 以内的 SVG 文件。可以存一份图稿副本。';
   enabled();
 }
 async function refreshFolders(){
   const ticket=++refreshTicket,k=kind();
   try{const v=await ipc('Folder',k);if(ticket===refreshTicket&&k===kind())renderFolder(v);}
   catch(e){if(ticket===refreshTicket&&k===kind()){renderFolder(null);cls(format(e),true);}}
 }
 q('kind').onchange=()=>{q('folder-name').value='';renderFolder(null);refreshFolders();};
 q('folder-pick').onclick=()=>perform(async()=>{
   const k=kind(),ticket=++refreshTicket,next=await ipc('PickFolder',k);
   if(next&&k===kind()&&ticket===refreshTicket){q('folder-name').value='';renderFolder(next);cls('已关联本轮文件夹。');}
 });
 q('folder-refresh').onclick=()=>perform(refreshFolders);
 q('folder-forget').onclick=()=>perform(async()=>{
   if(!folder)return;refreshTicket++;
   await ipc('ForgetFolder',kind(),folder.token);renderFolder(null);cls('已断开，磁盘上的 SVG 都保留。');
 });
 q('folder-add').onclick=()=>perform(async()=>{
   if(!folder)return;
   const n=q('folder-name').value.trim();if(!n)throw Error('请输入新文件名。');
   const actual=await ipc('AddFolderSVG',kind(),folder.token,n,current());
   await refreshFolders();cls('已创建「'+actual+'」，没有覆盖文件。');
 });
 function infoTick(info){
   receiver=info||null;const on=!!receiver;
   const updated=q('agent-token').value!==String(info?.token||'');q('agent-wake').checked=!!info?.wake;
   q('agent-start').hidden=on;q('agent-stop').hidden=!on;q('agent-settings').hidden=!on;q('agent-copy').hidden=!on;
   if(updated){q('agent-url').value=String(info?.url||'');q('agent-token').value=String(info?.token||'');}
   q('agent-stop').textContent=on&&info.items.length?'关闭并清空 '+info.items.length+' 份待审':'关闭本轮接收';
   op.textContent=on&&info.items.length?'本机文件 · '+info.items.length+' 待审':'本机文件';
   if(d.open&&tab==='agent'&&!prep){
     const nodes=q('agent-items'), items=info?.items||[], sig=items.map(i=>i.id).join('|')+'|'+on;
     if(sig!==nodes.dataset.items){nodes.dataset.items=sig;nodes.replaceChildren();
       if(!items.length)nodes.textContent=on?'暂无待审 SVG。':'本轮接收未开启。';
       else for(const i of items){
         const b=button('',short(i.name));b.removeAttribute('id');b.title=i.name;b.dataset.nativeItem='agent';
         b.onclick=()=>perform(async()=>{const x=await ipc('ReadInbox',i.id);preview(x);});nodes.append(b);
       }
     }
   }
   enabled();
 }
 async function checkReceiver(silent=false){
   const ticket=++recvTicket;
   try{const info=await ipc('ReceiveStatus');if(ticket===recvTicket)infoTick(info);}
   catch(e){if(ticket===recvTicket){infoTick(null);if(!silent)cls(format(e),true);}}
 }
 q('agent-start').onclick=()=>perform(async()=>{
   const ticket=++recvTicket,info=await ipc('StartReceiver');
   if(ticket===recvTicket)infoTick(info);if(info)cls('已开启本轮本机接收，所有来稿先预览。');
 });
 q('agent-stop').onclick=()=>perform(async()=>{
   recvTicket++;await ipc('StopReceiver');infoTick(null);cls('已关闭，临时凭据失效。');
 });
 q('agent-wake').onchange=()=>perform(async()=>{
   const on=q('agent-wake').checked,ticket=++recvTicket;
   try{const info=await ipc('SetReceiverWake',on);if(ticket===recvTicket)infoTick(info);cls(on?'本轮收到图稿时将尝试唤醒画板，不会自动打开图稿。':'已关闭来稿唤醒。');}
   catch(e){q('agent-wake').checked=!!receiver?.wake;throw e;}
 });
 q('agent-copy').onclick=()=>perform(async()=>{await ipc('CopyReceiver');cls('已复制本轮地址和凭据，只交给你信任的本机 Agent。');});
 q('agent-reveal').onclick=()=>{
   const on=q('agent-token').type==='password';q('agent-token').type=on?'text':'password';q('agent-reveal').textContent=on?'隐藏凭据':'显示凭据';q('agent-reveal').setAttribute('aria-pressed',String(on));
 };
 op.onclick=()=>openMenu(receiver?.items.length?'agent':'file');
 ipc('Ready').then(ok=>{
   if(!ok||menuReady)return;
   menuReady=true;$('open').after(op);document.body.append(d);
   $('open').title='导入 SVG 副本。要关联原文件，请用「本机文件 → 打开并关联 SVG」。';
   const offer=(anchor,id,label,kind)=>{
     if(!anchor)return;
     const el=button(id,label);el.onclick=()=>{const active=anchor.closest('dialog');if(active?.open)active.close();openMenu('folder',kind);};anchor.after(el);
   };
   offer($('personal-import'),'native-templates-folder','磁盘模板文件夹','template');
   offer($('art-save'),'native-icons-folder','磁盘图标文件夹','icon');
   currentPath();enabled();checkReceiver(true);
   window.setInterval(()=>{if(receiver&&!busy&&!document.hidden)checkReceiver(true);},2800);
   window.addEventListener('focus',()=>{if(receiver&&!busy)checkReceiver(true);});
   window.addEventListener('keydown',ev=>{
     if(ev.defaultPrevented||ev.repeat||ev.isComposing||ev.key.toLowerCase()!=='s'||!(ev.ctrlKey||ev.metaKey)||ev.altKey)return;
     if(!root)return;
     ev.preventDefault();ev.stopImmediatePropagation();
     const modal=document.querySelector('dialog[open]');
     if(modal&&(modal!==d||tab!=='file'||prep))return;
     perform(()=>saveDocument(ev.shiftKey));
   },true);
 }).catch(()=>{if($('open'))$('open').title=oldOpenTitle;});
})();