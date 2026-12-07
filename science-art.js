/* Inserting a local asset is distinct from replacing the document: each copy owns
   its IDs, SVG fragment references and live connector keys. No remote catalog. */
;(()=>{
  'use strict';
  const svg=(name,attrs={})=>{const n=document.createElementNS(NS,name);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;};
  const html=(name,attrs={},text='')=>{const n=document.createElement(name);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(text)n.textContent=text;return n;};
  const locked=n=>!!(n&&globalThis.sketchObjectIsLocked?.(n));
  const num=x=>Number(x.toPrecision(8));
  const specimens=[
    ['试管','<path d="M18 9H45M23 10v37a9 9 0 0 0 18 0V10" fill="none" stroke="#286f76" stroke-width="3" stroke-linecap="round"/><path d="M25 34q5-4 9-1t5 0v14a7 7 0 0 1-14 0Z" fill="#79c8c5"/><path d="M35 20h5m-5 6h5" stroke="#286f76" stroke-width="2"/>'],
    ['显微镜','<g fill="none" stroke="#325670" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"><path d="M35 8l10 6-12 19-10-6z" fill="#c4e4e6"/><path d="M38 9l3-4 7 4-3 5M29 31l-3 5M18 40h21M37 23c17 10 16 26-1 28M31 45v8M18 56h30"/><circle cx="39" cy="28" r="4" fill="#e7b35d"/></g>'],
    ['光源','<circle cx="32" cy="27" r="13" fill="#f3d594" stroke="#855d27" stroke-width="2.6"/><path d="M27 39v6h10v-6M28 50h8M32 4v5M10 27h5M49 27h5M15 10l4 4m30-4-4 4" fill="none" stroke="#855d27" stroke-width="3" stroke-linecap="round"/>'],
    ['样品瓶','<path d="M23 15h18v11l7 6v22H16V32l7-6Z" fill="#dce8f1" stroke="#48647d" stroke-width="2.8"/><rect x="22" y="7" width="20" height="9" rx="2" fill="#728fa6"/><rect x="17" y="35" width="30" height="12" fill="#f8faf5"/><path d="M23 41h18" stroke="#728fa6" stroke-width="2"/>'],
    ['细胞','<path d="M55 29c2 15-10 24-24 25C14 53 7 43 9 29 11 15 19 7 33 10c11 1 19 8 22 19Z" fill="#c3e6d8" stroke="#477867" stroke-width="2.8"/><ellipse cx="33" cy="31" rx="9" ry="7" fill="#a79abc" stroke="#716282" stroke-width="2"/><path d="m17 33 4 3m18 8 4-2m-8-25 3 2" stroke="#77a693" stroke-width="2.5" stroke-linecap="round"/>']
,
    ['苯环','<polygon points="32,7 54,19 54,45 32,57 10,45 10,19" fill="none" stroke="#29425a" stroke-width="3" stroke-linejoin="round"/><circle cx="32" cy="32" r="13" fill="none" stroke="#29425a" stroke-width="2"/>'],
    ['温度计','<path d="M27 37V12a5 5 0 0 1 10 0v25a12 12 0 1 1-10 0Z" fill="#fff8f1" stroke="#813d45" stroke-width="3"/><path d="M32 23v21" stroke="#d95864" stroke-width="4" stroke-linecap="round"/><circle cx="32" cy="47" r="6" fill="#d95864"/><path d="M42 15h7m-7 7h5m-5 7h7" stroke="#813d45" stroke-width="2"/>'],
    ['液滴','<path d="M32 7C26 20 13 29 13 41a19 19 0 0 0 38 0C51 29 38 20 32 7Z" fill="#a4d7ee" stroke="#2d648a" stroke-width="3"/><path d="M22 41c0 5 3 9 7 10" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>'],
    ['波浪光箭头 hν','<path d="M4 34q7-13 14 0t14 0t14 0h8" fill="none" stroke="#bc7529" stroke-width="3" stroke-linecap="round"/><path d="m50 27 10 7-10 7Z" fill="#bc7529"/><text x="10" y="21" font-size="13" fill="#984812" font-family="sans-serif">hν</text>'],
    ...['a','b','c','d'].map(k=>['分图角标 '+k,'<rect x="7" y="7" width="50" height="50" rx="14" fill="#20354d"/><text x="32" y="42" text-anchor="middle" font-size="31" font-weight="700" font-family="sans-serif" fill="#fff">'+k+'</text>'])
  ].map(([name,body],i)=>({id:'builtin-'+i,name,src:'<svg xmlns="'+NS+'" viewBox="0 0 64 64" width="64" height="64">'+body+'</svg>'}));
  const lim=Object.freeze({count:24,entry:1024*1024,total:8*1024*1024}), bytes=v=>new Blob([v]).size;
  const short=v=>cleanLayerName(v)||'SVG 素材';
  let dbPromise;
  const db=()=>{
    if(!globalThis.indexedDB)return Promise.reject(Error('本机不支持素材库存储；仍可直接插入。'));
    if(!dbPromise)dbPromise=new Promise((ok,fail)=>{
      const req=indexedDB.open('svg-sketchpad-scientific-assets-v1',1);
      req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('items'))req.result.createObjectStore('items',{keyPath:'id'});};
      req.onerror=()=>{dbPromise=null;fail(Error('无法打开本机素材库；仍可直接插入。'));};
      req.onsuccess=()=>{req.result.onversionchange=()=>{req.result.close();dbPromise=null;};ok(req.result);};
      req.onblocked=()=>{dbPromise=null;fail(Error('素材库正被另一个窗口占用。'));};
    });
    return dbPromise;
  };
  async function all(){const d=await db();return new Promise((ok,fail)=>{const tx=d.transaction('items'),q=tx.objectStore('items').getAll();q.onsuccess=()=>ok(q.result.filter(i=>typeof i?.id==='string'&&typeof i.src==='string'&&typeof i.name==='string').sort((a,b)=>a.name.localeCompare(b.name)));q.onerror=()=>fail(Error('读取本机素材失败。'));});}
  async function storeAsset(item,remove=false){
    const d=await db();return new Promise((ok,fail)=>{
      const tx=d.transaction('items','readwrite'),s=tx.objectStore('items');let reason=null;
      tx.oncomplete=ok;tx.onabort=()=>fail(reason||Error('保存失败，可能本机空间不足；画布未改变。'));tx.onerror=()=>{};
      if(remove){s.delete(item.id);return;}
      const q=s.getAll();q.onsuccess=()=>{
        const size=bytes(item.src);
        if(size>lim.entry||q.result.length>=lim.count||q.result.reduce((a,i)=>a+Number(i.bytes||bytes(i.src)||0),0)+size>lim.total){reason=Error('素材库最多 24 项、合计 8 MiB，单件最多 1 MiB；仍可直接插入。');tx.abort();return;}
        s.add({...item,bytes:size});
      };
    });
  }
  function prepare(src){
    src=String(src).trim().replace(/^\uFEFF/,'');
    if(!src)throw Error('请先选择素材、导入文件或粘贴一个 SVG 片段。');
    if(src.length>svgLimit)throw Error('单份 SVG 超出画布文件大小上限。');
    // Only explicitly supported SVG primitives are wrapped as a fragment.
    if(/^<(?:g|path|rect|line|circle|ellipse|polygon|polyline|text|defs|image|use|symbol|linearGradient|radialGradient)(?=[\s/>])/.test(src))
      src='<svg xmlns="'+NS+'" xmlns:xlink="http://www.w3.org/1999/xlink">'+src+'</svg>';
    const result=cleaned(src),r=result.r;
    if(!Array.from(r.querySelectorAll('path,rect,line,circle,ellipse,polygon,polyline,text,image,use')).some(n=>!n.closest('defs,symbol,marker,pattern,clipPath,mask,filter')))throw Error('此片段没有可见的静态图形。');
    // An unwrapped drawing may not declare its coordinate extent. Measure a
    // detached clone in a hidden local SVG viewport instead of guessing its origin.
    let box=r.viewBox.baseVal;
    if(!(box.width>0&&box.height>0)){
      const boxHost=html('div',{'aria-hidden':'true'});boxHost.className='art-measure';
      const ns=document.createElementNS(NS,'svg'),g=svg('g');ns.setAttribute('width','300');ns.setAttribute('height','150');
      for(const child of r.children)g.append(child.cloneNode(true));ns.append(g);
      // Isolation prevents duplicate IDs from resolving against the live artwork.
      boxHost.attachShadow({mode:'closed'}).append(ns);document.body.append(boxHost);
      try{const b=g.getBBox();
        const w=Math.max(1,b.width),h=Math.max(1,b.height),p=Math.max(1,Math.min(w,h)*.025);
        if([b.x,b.y,w,h].every(Number.isFinite)&&(b.width>0||b.height>0))r.setAttribute('viewBox',[num(b.x-p),num(b.y-p),num(w+2*p),num(h+2*p)].join(' '));
        else r.setAttribute('viewBox','0 0 300 150');
      }finally{boxHost.remove();}
    }
    const srcClean=xml.serializeToString(r);return {r,stripped:result.stripped,src:srcClean};
  }
  function remap(r,canvas){
    const all=[r,...r.querySelectorAll('*')],used=new Set([canvas.id,...Array.from(canvas.querySelectorAll('[id]'),n=>n.id)]),ids=new Map(),keys=new Map(),declared=new Set(),reserved=new Set();
    for(const n of [canvas,...canvas.querySelectorAll('[data-sketch-node],[data-sketch-from],[data-sketch-to]')])
      for(const k of ['data-sketch-node','data-sketch-from','data-sketch-to'])if(n.hasAttribute(k))reserved.add(n.getAttribute(k));
    for(const n of all)if(n.hasAttribute('data-sketch-node')){const k=n.getAttribute('data-sketch-node');if(declared.has(k)||!/^sn-[1-9]\d{0,10}$/.test(k))throw Error('片段里的连接端点编号重复或无效。');declared.add(k);}
    let serial=1,key=1;
    function fresh(){while(used.has('sketch-art-'+serial))serial++;const v='sketch-art-'+serial++;used.add(v);return v;}
    function ref(k){if(!ids.has(k))throw Error('这个素材引用了片段之外的 ID：'+k.slice(0,70)+'。请把对应的 defs 或图形也一起导入。');return ids.get(k);}
    for(const n of all){if(n.hasAttribute('id')&&n.id){if(ids.has(n.id))throw Error('素材有重复 ID：'+n.id.slice(0,70));ids.set(n.id,fresh());}}
    for(const n of all){
      if(n.id){const old=n.id;if(shape.has(n.localName)&&!explicitLayerName(n))n.setAttribute('data-sketch-label-default',short(old));n.id=ids.get(old);}
      for(const a of [...n.attributes]){
        if(a.localName==='id')continue;const v=a.value;
        if(a.localName==='href'&&v.trim().startsWith('#'))a.value='#'+ref(v.trim().slice(1));
        else if(a.localName==='aria-labelledby'||a.localName==='aria-describedby'){
          const names=v.trim().split(/\s+/).filter(k=>ids.has(k)).map(k=>ids.get(k));if(names.length)a.value=names.join(' ');else n.removeAttributeNode(a);
        }else if(a.localName==='data-sketch-link-label'){a.value=ref(v);}
        else if(['data-sketch-node','data-sketch-from','data-sketch-to'].includes(a.localName)){
          if(!declared.has(v))throw Error('片段有缺少端点的连线，请同时选择两个端点。');
          if(!keys.has(v)){while(reserved.has('sn-'+key))key++;const freshKey='sn-'+key++;reserved.add(freshKey);keys.set(v,freshKey);}a.value=keys.get(v);
        }else if(/url\s*\(/i.test(v)&&['style','fill','stroke','marker','marker-start','marker-mid','marker-end','clip-path','mask','filter','cursor','color-profile','color'].includes(a.localName.toLowerCase())){
          a.value=v.replace(/url\(\s*(['"]?)#([^)'"\s]+)\1\s*\)/gi,(_m,_q,id)=>'url(#'+ref(id)+')');
        }
      }
    }
    return fresh();
  }
  function insert(prepared,name){
    const canvas=root;if(!canvas||!canvas.isConnected)throw Error('请先打开画布。');
    if(locked(canvas))throw Error('画布已锁定。');
    const fragment=prepared.r.cloneNode(true),id=remap(fragment,canvas);
    const view=canvas.viewBox.baseVal,own=fragment.viewBox.baseVal;
    const fw=svgIntrinsicLength(fragment.getAttribute('width'))||own.width,fh=svgIntrinsicLength(fragment.getAttribute('height'))||own.height;
    const w=view.width||canvas.clientWidth||760,h=view.height||canvas.clientHeight||460,target=Math.min(w,h)*.23;
    if(![w,h,fw,fh,target].every(v=>Number.isFinite(v)&&v>0))throw Error('无有效的素材尺寸。');
    const k=target/Math.max(fw,fh),ww=fw*k,hh=fh*k,i=canvas.querySelectorAll('g[data-sketch-fragment="1"]').length%7;
    // Keep the nested SVG viewport (including %, viewBox, aspect ratio and clip).
    fragment.setAttribute('width',num(ww));fragment.setAttribute('height',num(hh));fragment.setAttribute('x','0');fragment.setAttribute('y','0');
    const wrapper=svg('g',{id,'data-sketch-label':short(name),'data-sketch-fragment':'1',transform:'translate('+num(view.x+(w-ww)/2+i*target*.08)+' '+num(view.y+(h-hh)/2+i*target*.08)+')'});
    wrapper.append(fragment);
    const before=current();
    if(canvas.getElementsByTagName('*').length+wrapper.getElementsByTagName('*').length+2>globalThis.sketchNodeLimit||before.length+xml.serializeToString(wrapper).length+8>svgLimit)throw Error('插入会超过画布大小或元素数量限制；原图未改变。');
    canvas.append(wrapper);
    try{snap(before);select(wrapper);notify('已追加「'+short(name)+'」，原画布保留，可撤销。');return wrapper;}catch(e){wrapper.remove();throw e;}
  }
  const opener=html('button',{id:'art-launcher',type:'button',title:'把图标、SVG 文件或片段追加到当前画布'},'插入素材');
  $('open').after(opener);
  const dlg=html('dialog',{id:'art-dialog','aria-labelledby':'art-heading'});document.body.append(dlg);
  dlg.innerHTML='<h2 id="art-heading">插入 SVG 素材</h2><p>追加到当前图，不替换画布。素材只在本机读取。</p><div class="art-grid"><section><h3>原创科研图标</h3><div id="art-built"></div><h3>我的本机素材</h3><div id="art-local"></div><button type="button" id="art-delete" hidden>删除这份本机素材</button><button type="button" id="art-confirm-delete" hidden>确认删除</button></section><section><label>本地 SVG 文件<input type="file" id="art-file" accept=".svg,image/svg+xml"></label><label>或粘贴 SVG / 静态片段<textarea id="art-source" rows="3" spellcheck="false" placeholder="完整 SVG，或 &lt;g&gt;…&lt;/g&gt;"></textarea></label><button type="button" id="art-prepare">检查并预览片段</button><label>素材名称<input id="art-name" maxlength="64" placeholder="例如：试管"></label><div class="art-preview"><img id="art-preview" alt="素材预览" hidden></div><label id="art-consent-wrap" hidden><input type="checkbox" id="art-consent">接受移除不支持的内容，只保留静态图形</label></section></div><p id="art-status" role="status" aria-live="polite"></p><footer><button type="button" id="art-save">存入本机素材库</button><button type="button" id="art-close">取消</button><button class="primary" type="button" id="art-insert">插入当前画布</button></footer>';
  const D=k=>dlg.querySelector('#art-'+k),status=t=>{D('status').textContent=t;};
  let prep=null,local=null,url='',docAtOpen=null,rev=0;
  function sync(){
    const ok=!!prep&&(!prep.stripped||D('consent').checked);
    D('save').disabled=!ok||!!local;D('insert').disabled=!ok;D('delete').hidden=!local;D('consent-wrap').hidden=!prep?.stripped;
  }
  function clear(){rev++;prep=null;local=null;D('consent').checked=false;D('confirm-delete').hidden=true;if(url){URL.revokeObjectURL(url);url='';}D('preview').removeAttribute('src');D('preview').hidden=true;sync();}
  function show(src,name,id=null){
    clear();try{prep=prepare(src);local=id;D('name').value=short(name);
      url=URL.createObjectURL(new Blob([prep.src],{type:'image/svg+xml'}));D('preview').src=url;D('preview').hidden=false;
      status(prep.stripped?'预览已去掉 '+prep.stripped+' 项不支持的内容，请检查。':'可插入当前画布。');}
    catch(e){status(e.message);}sync();
  }
  function choices(box,items,isLocal){
    box.replaceChildren();for(const item of items){const b=html('button',{type:'button','data-art-id':item.id},item.name);if(!isLocal){const art=prepare(item.src);const thumb=art.r;thumb.setAttribute('width','27');thumb.setAttribute('height','27');thumb.setAttribute('aria-hidden','true');b.prepend(thumb);}b.onclick=()=>{D('source').value='';D('file').value='';show(item.src,item.name,isLocal?item.id:null);};box.append(b);}
    if(isLocal&&!items.length)box.textContent='还没有素材。可以把右侧预览存入本机。';
  }
  async function reloadList(){try{choices(D('local'),await all(),true);}catch(e){D('local').textContent=e.message;}}
  choices(D('built'),specimens,false);
  opener.onclick=()=>{docAtOpen=root;clear();D('source').value='';D('file').value='';D('name').value='';status('先选左边图标，或导入自己的素材。');dlg.showModal();reloadList();};
  D('source').oninput=()=>{clear();status('点「检查并预览片段」后再插入。');};
  D('prepare').onclick=()=>show(D('source').value,D('name').value||'粘贴的素材');
  D('file').onchange=async()=>{const f=D('file').files[0];clear();D('source').value='';if(!f)return;const token=rev;
    if(f.size>svgLimit){status('SVG 文件超出画布文件大小上限。');return;}
    try{const src=await f.text();if(token===rev&&dlg.open)show(src,f.name.replace(/\.svg$/i,''));}catch{if(token===rev)status('读取文件失败。');}};
  D('consent').onchange=sync;D('close').onclick=()=>dlg.close();
  dlg.addEventListener('close',()=>{clear();docAtOpen=null;});
  D('insert').onclick=()=>{if(!prep||docAtOpen!==root||D('insert').disabled){status('图稿可能已切换，请重新选择素材。');return;}
    try{insert(prep,D('name').value);dlg.close();}catch(e){status(e.message);}};
  D('save').onclick=async()=>{if(!prep||D('save').disabled)return;
    const id='user-'+(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)),token=rev;
    const item={id,name:short(D('name').value),src:prep.src};D('save').disabled=true;
    try{await storeAsset(item);if(token===rev&&dlg.open){local=id;status('已保存到本机素材库。');await reloadList();}}catch(e){if(token===rev)status(e.message);}sync();};
  D('delete').onclick=()=>{D('confirm-delete').hidden=false;status('只删除素材库里的副本，不影响画布内的图形。');};
  D('confirm-delete').onclick=async()=>{if(!local)return;const old=local,t=rev;
    try{await storeAsset({id:old},true);if(t===rev){local=null;D('confirm-delete').hidden=true;await reloadList();sync();status('已删除本机副本，当前预览仍可插入。');}}catch(e){status(e.message);}};
  globalThis.sketchFragment=Object.freeze({prepare,insert,remap});
  // Color controls complement (rather than replace) the legacy simple fill row.
  const pal=html('fieldset',{id:'art-palette'});pal.innerHTML='<legend>科研配色</legend><label>应用到<select id="art-paint"><option value="fill">填充</option><option value="stroke">描边</option></select></label><label>色板<select id="art-palette-kind"><option value="okabe">Okabe–Ito 色盲友好</option><option value="muted">期刊低饱和</option><option value="mono">灰度打印</option></select></label><div id="art-swatches"></div><label>自选色<input id="art-color" type="color" value="#0072b2"></label><small id="art-color-help"></small>';
  $('fields').after(pal);const P=k=>pal.querySelector('#art-'+k);
  const palettes={okabe:['#0072b2','#e69f00','#56b4e9','#009e73','#f0e442','#d55e00','#cc79a7','#000000'],muted:['#496a81','#67856c','#9a6b5c','#877b9e','#a48a53','#5e8788'],mono:['#222222','#515151','#808080','#ababab','#d5d5d5','#f2f2f2']};
  const target=()=>selected&&root?.contains(selected)&&!locked(selected)&&shape.has(selected.localName)&&!selected.closest('defs,mask,pattern,marker,clipPath,filter,symbol')?selected:null;
  function paint(c){const n=target();if(!n||!/^#[\da-f]{6}$/i.test(c))return;const attr=P('paint').value==='stroke'?'stroke':'fill',old=current();setAttr(n,attr,c,/^#[\da-f]{6}$/i);snap(old);select(n);notify('已修改'+(attr==='fill'?'填充色':'描边色')+'：'+c+'，可撤销。');}
  function paletteState(){const n=target();P('color').disabled=!n;P('swatches').querySelectorAll('button').forEach(b=>b.disabled=!n);P('color-help').textContent=n?'点击色块会立即换色，可撤销。':'先选一个未锁定的图形。';}
  function swatches(){P('swatches').replaceChildren();for(const c of palettes[P('palette-kind').value]||palettes.okabe){const b=html('button',{type:'button','aria-label':'应用颜色 '+c,title:c});b.style.backgroundColor=c;b.onclick=()=>paint(c);P('swatches').append(b);}paletteState();}
  P('palette-kind').onchange=swatches;P('color').onchange=()=>paint(P('color').value);
  new MutationObserver(paletteState).observe($('selected'),{childList:true});swatches();
})();