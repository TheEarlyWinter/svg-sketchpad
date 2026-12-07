/* Offline, origin/profile-scoped persistence. The two legacy namespaces are read only. */
;(() => {
  'use strict';
  const DB_NAME = 'svg-sketchpad-library', VERSION = 1, FILE_MAX = 4 * 1024 * 1024;
  const limits = Object.freeze({draft:12, template:24});
  const prefixes = {draft:'svg-sketchpad:local-draft:v1:',template:'sketch.personalTemplate.v1.'};
  const ids = {draft:/^[a-z0-9-]{8,80}$/i,template:/^[a-f0-9]{32}$/};
  const migration = 'legacy-localStorage-v1', enc = new TextEncoder();
  const key = (kind,id) => kind + ':' + id;
  const byteSize = s => s.length > FILE_MAX ? FILE_MAX + 1 : enc.encode(s).byteLength;
  const issue = message => Object.assign(new Error(message),{name:'LibraryError'});
  const isKind = type => Object.hasOwn(limits,type);
  const validTime = t => Number.isSafeInteger(t) && t > 0 && t <= 8640000000000000;
  function uid(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');}
  function checkSvg(svg){if(typeof svg!=='string'||!svg.length||byteSize(svg)>FILE_MAX)throw issue('单份 SVG 超过 4 MiB 或为空；本次未保存。');}
  const normalName = n => n.normalize('NFKC').toLowerCase();
  const legacyWarn = '旧版本机数据尚未迁移；原数据未改动。可导出 SVG 备份。';
  const noDB = 'IndexedDB 不可用：不能保存改动。旧记录可只读恢复或导出；请检查浏览器存储权限。';
  let cached, conn, legacyComplete=false, legacyNote='', channel;
  try{channel=new BroadcastChannel('svg-sketchpad-library-changes:v1');}catch{}
  const listeners=new Set();
  if(channel)channel.onmessage=e=>{if(isKind(e.data))for(const cb of listeners)cb(e.data);};
  function announce(kind){try{channel?.postMessage(kind);}catch{}}
  function ask(request){return new Promise((yes,no)=>{request.onsuccess=()=>yes(request.result);request.onerror=()=>no(request.error);});}
  function tx(db,names,mode,work){
    const t=db.transaction(names,mode), stores=Object.fromEntries(names.map(n=>[n,t.objectStore(n)]));
    const completed=new Promise((res,rej)=>{t.oncomplete=res;t.onabort=()=>rej(t.error||new DOMException('交易取消','AbortError'));});
    const result=Promise.resolve().then(()=>work(stores)).catch(e=>{try{t.abort();}catch{}throw e;});
    return Promise.all([result,completed]).then(([v])=>v);
  }
  function connect(){
    return new Promise((res,rej)=>{
      let blocked=false;
      const req=window.indexedDB.open(DB_NAME,VERSION);
      req.onupgradeneeded=()=>{const d=req.result;d.createObjectStore('items',{keyPath:'key'}).createIndex('kind','kind');d.createObjectStore('content');d.createObjectStore('settings');};
      req.onerror=()=>rej(req.error);req.onblocked=()=>{blocked=true;rej(issue('其他窗口正占用旧数据库；请关闭其他画板窗口后重试。'));};
      req.onsuccess=()=>{const db=req.result;if(blocked){db.close();return;}conn=db;
        const reset=()=>{db.close();if(conn===db){cached=null;conn=null;legacyComplete=false;}};
        db.onversionchange=reset;db.onclose=reset;res(db);};
    });
  }
  function legacyRecord(storage,kind,id) {
    const raw=storage.getItem(prefixes[kind]+id);if(raw==null)return null;
    const broken=()=>({meta:{key:key(kind,id),kind,id,name:'无法读取的'+(kind==='draft'?'草稿':'模板'),rev:null,updated:0,created:0,broken:true},svg:null});
    // Bound malformed legacy inputs without reading unrelated localStorage keys/values.
    if(raw.length>FILE_MAX*2+8192)return broken();
    try{
      const r=JSON.parse(raw);
      if(r.v!==1||r.id!==id||typeof r.name!=='string'||!r.name.trim()||r.name.length>512)throw Error();
      checkSvg(r.svg);
      if(kind==='draft'&&(!ids.draft.test(r.rev)||!validTime(r.updated)))throw Error();
      if(kind==='template'&&!validTime(r.created))throw Error();
      return {meta:{key:key(kind,id),kind,id,name:r.name,rev:kind==='draft'?r.rev:null,updated:r.updated||r.created,created:r.created||r.updated},svg:r.svg};
    }catch{return broken();}
  }
  function legacyRows(kind){
    const s=window.localStorage,rows=[];
    for(let i=0;i<s.length;i++){const k=s.key(i);if(k?.startsWith(prefixes[kind])){
      const id=k.slice(prefixes[kind].length);if(ids[kind].test(id)){const rec=legacyRecord(s,kind,id);if(rec)rows.push(rec);}
    }}return rows;
  }
  async function upgradeLegacy(db){
    // The marker and all data are committed atomically. Deleted migrated items never reappear.
    // Do not erase the old keys: the old app and a user backup remain usable.
    await tx(db,['settings','items','content'],'readwrite',async s=>{
      if(await ask(s.settings.get(migration)))return;
      for(const kind of ['draft','template'])for(const {meta,svg} of legacyRows(kind)){
        if(await ask(s.items.getKey(meta.key))!==undefined)continue;
        await ask(s.items.put(meta));if(svg!==null)await ask(s.content.put(svg,meta.key));
      }
      await ask(s.settings.put({at:Date.now()},migration));
    });
  }
  function db(){
    if(!cached)cached=connect().then(async handle=>{
      try{await upgradeLegacy(handle);legacyComplete=true;legacyNote='';}
      catch{legacyComplete=false;legacyNote=legacyWarn;}
      return handle;
    }).catch(e=>{cached=null;throw e;});return cached;
  }
  function oldList(kind){
    try{return legacyRows(kind).map(r=>({...r.meta,readOnly:true}));}catch{return [];}
  }
  async function list(kind){
    if(!isKind(kind))throw issue('未知分类。');
    let rows=[],warning=legacyNote;
    try{const h=await db();rows=await tx(h,['items'],'readonly',s=>ask(s.items.index('kind').getAll(kind)));
      warning=legacyNote;
      if(!legacyComplete){const keys=new Set(rows.map(x=>x.key));rows.push(...oldList(kind).filter(x=>!keys.has(x.key)));}
    }catch{rows=oldList(kind);warning=noDB;}
    rows.sort((a,b)=>(kind==='draft'?b.updated-a.updated:b.created-a.created)||a.id.localeCompare(b.id));
    return {rows,warning};
  }
  async function get(kind,id){
    if(!isKind(kind)||!ids[kind].test(id))return null;
    try{
      const h=await db(),k=key(kind,id);
      const row=await tx(h,['items','content'],'readonly',async s=>{
        const [meta,svg]=await Promise.all([ask(s.items.get(k)),ask(s.content.get(k))]);
        if(!meta)return null;
        if(meta.broken||typeof svg!=='string')return {...meta,broken:true};
        return {...meta,svg};
      });
      if(row||legacyComplete)return row;
    }catch{}
    try{const old=legacyRecord(window.localStorage,kind,id);if(old)return {...old.meta,svg:old.svg,readOnly:true};}catch{}
    return null;
  }
  async function writable(){
    const h=await db();
    // When an old store could not be copied, never overwrite a name/id that exists only there.
    // Existing and legacy records stay readable and SVG export remains available.
    if(!legacyComplete){try{await upgradeLegacy(h);legacyComplete=true;legacyNote='';}catch{throw issue(legacyWarn+' 为避免覆盖，暂不写入。');}}
    return h;
  }
  async function putDraft(job){
    checkSvg(job.svg);
    const h=await writable(), result=await tx(h,['items','content'],'readwrite',async s=>{
      const rows=await ask(s.items.index('kind').getAll('draft'));
      let id=job.id, old=rows.find(r=>r.id===id);
      if(!ids.draft.test(id)||old?.broken||(old?.rev??null)!==job.rev){id=uid();old=null;} // concurrent window: fork rather than clobber
      const k=key('draft',id), m={key:k,kind:'draft',id,name:String(job.name).slice(0,512),rev:uid(),updated:Date.now(),created:old?.created||Date.now()};
      await ask(s.content.put(job.svg,k));await ask(s.items.put(m)); // pruning rolls back with failed save
      const keep=new Set([id]);if(job.protect&&rows.some(r=>r.id===job.protect))keep.add(job.protect);
      for(const r of rows.sort((a,b)=>b.updated-a.updated||a.id.localeCompare(b.id)))if(keep.size<limits.draft)keep.add(r.id);
      for(const r of rows)if(!keep.has(r.id)){await ask(s.items.delete(r.key));await ask(s.content.delete(r.key));}
      return m;
    });announce('draft');return result;
  }
  async function putTemplate(input){
    if(!input.id)checkSvg(input.svg);
    const name=String(input.name||'').trim();if(!name||name.length>512)throw issue('请输入有效的模板名称。');
    const h=await writable(), result=await tx(h,['items','content'],'readwrite',async s=>{
      const rows=await ask(s.items.index('kind').getAll('template')),old=input.id?rows.find(r=>r.id===input.id):null;
      if(input.id&&(!old||old.broken||old.rev!==input.rev))throw issue('这份模板已变动或已删除；请重新打开模板列表。');
      if(!old&&rows.length>=limits.template)throw issue('本机最多可保存 '+limits.template+' 份模板。请先备份并删除不用的模板。');
      if(rows.some(r=>r!==old&&normalName(r.name)===normalName(name)))throw issue('已有同名模板，请换一个名字。旧模板不会被覆盖。');
      const id=old?.id||uid(), k=key('template',id), meta={key:k,id,kind:'template',name,created:old?.created||Date.now(),updated:Date.now(),rev:uid()};
      if(!old)await ask(s.content.put(input.svg,k));await ask(s.items.put(meta));return meta;
    });announce('template');return result;
  }
  async function remove(kind,id,rev){
    if(!isKind(kind)||!ids[kind].test(id))throw issue('无效的记录。');
    const h=await writable(),k=key(kind,id);
    await tx(h,['items','content'],'readwrite',async s=>{
      const old=await ask(s.items.get(k));
      if(!old||old.rev!==rev)throw issue('这份记录已变动或已删除；请重新选择。');
      await ask(s.items.delete(k));await ask(s.content.delete(k));
    });announce(kind);
  }
  globalThis.sketchLibrary=Object.freeze({list,get,putDraft,putTemplate,remove,limits,byteSize,FILE_MAX,uid,onChange(cb){listeners.add(cb);return ()=>listeners.delete(cb);}});
})();
