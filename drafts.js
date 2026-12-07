/* Device-only recovery. Never writes an imported file, never restores without a click. */
;(() => {
  'use strict';
  const trigger = document.getElementById('drafts');
  if (!(trigger instanceof HTMLButtonElement) || trigger.dataset.draftsReady) return;
  trigger.dataset.draftsReady = '1';

  const lib=globalThis.sketchLibrary, newId=lib.uid;
  const wrap = document.createElement('span'), indicator = document.createElement('small');
  wrap.className = 'drafts-tools'; indicator.id = 'drafts-indicator';
  indicator.setAttribute('role', 'status');
  trigger.before(wrap); wrap.append(trigger, indicator);
  trigger.setAttribute('aria-haspopup', 'dialog'); trigger.setAttribute('aria-controls', 'drafts-dialog');

  const d = document.createElement('dialog');
  d.id = 'drafts-dialog'; d.setAttribute('aria-labelledby', 'drafts-heading');
  // Only static interface markup here. File names, errors and SVG data never enter HTML.
  d.innerHTML = `
    <h2 id="drafts-heading">本机草稿</h2>
    <p class="drafts-intro">编辑后自动保留最近 12 张画布，每张最多 4 MiB；每张只留最近一次修改。恢复只替换画布，不会改写原 SVG。</p>
    <p class="drafts-note">草稿保存在本机 IndexedDB，不会上传。同一浏览器配置、同一地址下会迁移老版草稿，原记录保留。清理数据或关闭无痕窗口可能使草稿丢失，重要版本请导出 SVG。</p>
    <p id="drafts-message" role="status"></p>
    <div id="drafts-unsaved"></div>
    <ul id="drafts-list" aria-label="可恢复的本机草稿"></ul>
    <section id="drafts-confirmation" aria-labelledby="drafts-action-title" hidden>
      <h3 id="drafts-action-title"></h3><p id="drafts-action-note"></p>
      <div class="drafts-actions"><button type="button" id="drafts-cancel">返回列表</button><button type="button" id="drafts-confirm" class="primary"></button></div>
    </section>
    <footer><button type="button" id="drafts-retry" hidden>重试保存</button><button type="button" id="drafts-close" autofocus>关闭</button></footer>`;
  document.body.append(d);
  const get = id => d.querySelector('#' + id);
  const list = get('drafts-list'), msg = get('drafts-message'), panel = get('drafts-confirmation');
  const close = get('drafts-close'), cancel = get('drafts-cancel'), confirm = get('drafts-confirm'), retry = get('drafts-retry');
  let active={id:newId(),rev:null,seq:0},pending=null,tail=Promise.resolve(),inFlight=0,refreshSeq=0;
  let rows=[], readError='', notice='', restoring=null, question=null, acting=false;
  const failed=new Map(), busyDocs=new Map();
  const when=new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
  function problem(e){
    if(e?.name==='LibraryError')return e.message;
    return e?.name==='QuotaExceededError'||e?.code===22?'本机空间不足，草稿未保存。旧草稿仍保留；请导出 SVG，或清理空间后重试。':'无法写入 IndexedDB，草稿未保存。请先导出 SVG 并检查浏览器存储权限。';
  }
  function backup(svg,name){
    const out=cleaned(svg), safe=xml.serializeToString(out.r);
    const fn=(String(name||'草稿').replace(/\.svg$/i,'').replace(/[<>:"/\\|?*\x00-\x1F]/g,'-').slice(0,100)||'草稿')+'-草稿.svg';
    save(new Blob([safe],{type:'image/svg+xml;charset=utf-8'}),'svg',fn);
  }
  function paintStatus(){
    const entry=failed.get(active),old=failed.size>(entry?1:0),writing=(busyDocs.get(active)||0)>0||!!pending;
    const saved=rows.find(r=>r.id===active.id&&!r.broken);
    const reason=entry?.err||readError||(old?'上一张画布尚未存入本机；可在这里重试或导出临时副本。':'');
    indicator.dataset.state=reason?'error':writing?'pending':'ok';
    indicator.textContent=entry?'草稿未保存':readError?'存储受限':old?'上次草稿未存':writing?'正在保存':saved?'已存本机':rows.length?rows.length+' 份可查看':'编辑后自动存';
    indicator.title=trigger.title=reason||(writing?'画布正在写入 IndexedDB。':saved?'当前画布已存于本机：'+when.format(saved.updated):'编辑后写入本机草稿，重要版本请导出 SVG。');
    msg.dataset.state=reason?'error':'';
    msg.textContent=reason||notice||(rows.length?'按最后修改时间排列，最新的在前。':'还没有本机草稿。编辑后会自动保存。');
    retry.hidden=(!reason||!!question);get('drafts-unsaved').hidden=!!question;
    const lost=document.createDocumentFragment();
    for(const [doc,job] of failed){
      const b=document.createElement('button');b.type='button';b.textContent='导出未保存副本：'+job.name;
      b.onclick=()=>{try{backup(job.svg,job.name);}catch(ex){notice=ex.message;paintStatus();}};lost.append(b);
    }
    get('drafts-unsaved').replaceChildren(lost);
  }
  function paintList() {
    const fragment = document.createDocumentFragment();
    for (const r of rows) {
      const row = document.createElement('li'), label = document.createElement('div'), name = document.createElement('strong');
      row.className = 'draft-row'; row.dataset.draftId = r.id; label.className = 'drafts-label';
      name.textContent = r.name; name.dir = 'auto';
      const time = document.createElement('small');
      time.textContent = r.broken ? '记录损坏，不能恢复' : when.format(r.updated) + (r.id === active.id ? ' · 当前画布' : '');
      label.append(name, time);
      const actions = document.createElement('div'); actions.className = 'drafts-actions';
      const restore = document.createElement('button'), discard = document.createElement('button');
      restore.type = discard.type = 'button'; restore.className = 'draft-restore'; discard.className = 'draft-discard';
      restore.textContent = '恢复'; discard.textContent = '丢弃'; restore.disabled = !!r.broken;
      restore.setAttribute('aria-label', '恢复 ' + r.name); discard.setAttribute('aria-label', '丢弃 ' + r.name);
      restore.addEventListener('click', () => {
        let dirty = true;
        try { if (typeof globalThis.sketchHasUnsaved === 'function') dirty = Boolean(globalThis.sketchHasUnsaved()); } catch {}
        if (dirty) ask('restore', r); else act('restore', r);
      });
      discard.addEventListener('click', () => ask('discard', r));
      const download=document.createElement('button');download.type='button';download.className='draft-backup';download.textContent='导出 SVG';download.disabled=!!r.broken;
      download.onclick=async()=>{try{const value=await lib.get('draft',r.id);if(!value||value.broken)throw Error('草稿不可读取。');backup(value.svg,value.name);}catch(ex){notice=ex.message;paintStatus();}};
      discard.disabled=!!r.readOnly;
      actions.append(restore,download,discard); row.append(label, actions); fragment.append(row);
    }
    list.replaceChildren(fragment);
  }
  async function refreshRows(){
    const seq=++refreshSeq;
    try{const result=await lib.list('draft');if(seq!==refreshSeq)return;rows=result.rows;readError=result.warning;}
    catch{if(seq!==refreshSeq)return;readError='无法读取本机草稿；请检查浏览器存储权限。';}
    if(d.open)paintList();paintStatus();
  }
  function queue(job){
    if(job.saving)return job.saving;
    inFlight++;busyDocs.set(job.doc,(busyDocs.get(job.doc)||0)+1);paintStatus();
    const work=async()=>{
      try{
        const result=await lib.putDraft({id:job.doc.id,rev:job.doc.rev,name:job.name,svg:job.svg,protect:job.protect});
        job.doc.id=result.id;job.doc.rev=result.rev;failed.delete(job.doc);
        return true;
      }catch(e){if(job.seq===job.doc.seq){job.err=problem(e);failed.set(job.doc,job);}return false;}
      finally{
        inFlight--;const count=busyDocs.get(job.doc)-1;if(count)busyDocs.set(job.doc,count);else busyDocs.delete(job.doc);
        job.saving=null;await refreshRows();
      }
    };
    tail=tail.then(work,work);job.saving=tail;return tail;
  }
  function writePending(){
    const job=pending;pending=null;
    if(job)return queue(job);
    const here=active;return tail.then(()=>!failed.has(here));
  }
  function changed(serialized){
    if(!root)return;
    try{
      const svg=typeof serialized==='string'?serialized:current();
      pending={doc:active,seq:++active.seq,name:String(base||'未命名画布.svg').slice(0,512),svg,protect:restoring?.id};
      notice='';paintStatus();
      // Start on the next microtask, instead of relying on an async pagehide transaction.
      // Sequential in-flight writes retain their document identity even when install() switches canvas synchronously.
      if(!inFlight)queueMicrotask(()=>{if(pending)writePending();});
      else tail.then(()=>{if(pending)writePending();});
    }catch{notice='无法生成本次草稿，请导出 SVG。';paintStatus();}
  }
  function opened(){
    if(pending)writePending();
    active=restoring?{id:restoring.id,rev:restoring.rev,seq:0}:{id:newId(),rev:null,seq:0};
    notice='';paintStatus();
  }
  function resetQuestion(focus) {
    const old = question; question = null; panel.hidden = true; list.hidden = false; close.hidden = false; paintStatus();
    if (focus && old) {
      const row = [...list.children].find(el => el.dataset.draftId === old.r.id);
      (row?.querySelector(old.kind === 'discard' ? '.draft-discard' : '.draft-restore') || close).focus();
    }
  }
  function ask(kind, r) {
    question = {kind, r}; list.hidden = true; close.hidden = true; panel.hidden = false; retry.hidden = true;
    get('drafts-action-title').textContent = kind === 'discard' ? '丢弃这份本机草稿？' : '用草稿替换已修改的画布？';
    get('drafts-action-note').textContent = kind === 'discard'
      ? '“' + r.name + '”的本机草稿将被删除。当前画布和原文件不会改变。'
      : '将恢复“' + r.name + '”并清空当前撤销记录。要永久保留当前版本，请先返回并导出 SVG。';
    confirm.textContent = kind === 'discard' ? '确认丢弃' : '确认恢复'; cancel.focus();
  }
  async function act(kind,shown){
    if(acting)return;acting=true;confirm.disabled=true;
    try{
      const r=await lib.get('draft',shown.id);
      if(!r||r.rev!==shown.rev)throw Error('这份草稿刚被更新或删除，请重新选择。');
      if(kind==='discard'){
        await lib.remove('draft',r.id,r.rev);
        if(active.id===r.id){active={id:newId(),rev:null,seq:0};}
        notice='已丢弃这份本机草稿，当前画布和原文件未改变。';resetQuestion(false);await refreshRows();close.focus();return;
      }
      if(r.broken)throw Error('草稿内容损坏，不能恢复。');
      // Finish old checkpoint before switching; do not silently discard a failed edit.
      if(!await writePending())throw Error('当前草稿未存入本机。请导出副本，并重试保存后再恢复。');
      restoring=r;install(r.svg,r.name,false);
      const safe=current();
      if(safe!==r.svg)changed(safe);
      resetQuestion(false);d.close();await refreshRows();notify('已恢复本机草稿“'+r.name+'”。原文件未改变。');
    }catch(e){notice=(kind==='restore'?'恢复失败：':'丢弃失败：')+(e?.message||'本机存储不可用。');resetQuestion(false);await refreshRows();close.focus();}
    finally{restoring=null;acting=false;confirm.disabled=false;}
  }
  trigger.addEventListener('click',()=>{
    if(d.open)return;notice='';resetQuestion(false);writePending();d.showModal();refreshRows();close.focus();
  });
  confirm.onclick=()=>{if(question)act(question.kind,question.r);};cancel.onclick=()=>resetQuestion(true);close.onclick=()=>d.close();
  retry.onclick=async()=>{if(pending)await writePending();for(const job of [...failed.values()])if(job.seq===job.doc.seq)await queue(job);await refreshRows();};
  d.addEventListener('cancel',e=>{if(acting||question){e.preventDefault();if(!acting)resetQuestion(true);}});
  d.addEventListener('close',()=>resetQuestion(false));
  lib.onChange(kind=>{if(kind==='draft')refreshRows();});
  window.addEventListener('focus',refreshRows);
  window.addEventListener('pagehide',writePending);
  // The browser may terminate outstanding async transactions on exit. Never promise a still-pending save.
  window.addEventListener('beforeunload',e=>{if(pending||inFlight||failed.size){writePending();e.preventDefault();e.returnValue='';}});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')writePending();else refreshRows();});
  globalThis.sketchDraftChanged=changed;globalThis.sketchDraftBeforeSwitch=writePending;globalThis.sketchDraftOpened=opened;
  refreshRows();
})();