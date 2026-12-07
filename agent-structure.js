/* Offline SVG structural plans. Values are data, never source code or selectors.
   Public API: brief(svg?), preview(plan, svg?), apply(plan). preview never edits the canvas. */
;(() => {
  'use strict';
  const NSURI='http://www.w3.org/2000/svg', SCHEMA='svg-sketch/structure-v1';
  const MAX_BYTES=128*1024, MAX_OPS=120, MAX_EL=globalThis.sketchNodeLimit||3500;
  const geom={
    rect:['x','y','width','height','rx','ry'],circle:['cx','cy','r'],ellipse:['cx','cy','rx','ry'],
    line:['x1','y1','x2','y2'],text:['x','y','font-size'],image:['x','y','width','height'],
    use:['x','y','width','height'],g:[],polygon:[],polyline:[],path:[]
  };
  const creatable=['rect','circle','ellipse','line','text','g'];
  const paints=['fill','stroke','stroke-width','opacity'];
  const limits={ops:MAX_OPS,jsonBytes:MAX_BYTES,svgElements:MAX_EL,coordinateMagnitude:100000,textCharacters:512};
  const idOK=/^[A-Za-z_\u3400-\u9fff][A-Za-z0-9_.:\-\u3400-\u9fff]{0,63}$/u;
  const validKey=/^sn-[1-9][0-9]{0,10}$/;
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const no=(msg)=>{throw Error(msg);};
  const nodesIn=n=>[n,...n.querySelectorAll('*')];
  const rootLabelAttr='data-sketch-label', lockAttr='data-sketch-locked', keyAttr='data-sketch-node';
  const linkFrom='data-sketch-from', linkTo='data-sketch-to', linkLabel='data-sketch-link-label';
  const isLink=n=>n.localName==='path'&&n.getAttribute('data-sketch-connector')==='1';
  const isLabel=n=>n.localName==='text'&&n.hasAttribute(linkLabel);
  const blockedSubtree=n=>n.getAttribute(lockAttr)==='1'||n.querySelector('['+lockAttr+'="1"]');
  const locked=n=>!!n.closest('['+lockAttr+'="1"]');
  const serial=n=>new XMLSerializer().serializeToString(n);
  const bytes=s=>new Blob([s]).size;
  const make=(r,t)=>r.ownerDocument.createElementNS(NSURI,t);
  const selectorExcluded='defs,symbol,clipPath,mask,marker,pattern,filter';
  const drawable=n=>n.namespaceURI===NSURI&&own(geom,n.localName)&&!n.closest(selectorExcluded);
  const textOK=s=>typeof s==='string'&&s.length<=limits.textCharacters&&!/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(s);
  const plain=o=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
  const guard=(o,allowed)=>{if(!plain(o))no('预期普通 JSON 对象。');for(const k of Object.keys(o))if(!allowed.includes(k))no('不支持字段：'+k);};
  const refOK=s=>typeof s==='string'&&(idOK.test(s)||/^@[1-9]\d{0,4}$/.test(s));
  const baseCode=s=>{
    // A deterministic edit fingerprint, not an authentication token. UI also compares the exact source.
    let a=2166136261,b=0x9e3779b9;
    for(let i=0;i<s.length;i++){const v=s.charCodeAt(i);a=Math.imul(a^v,16777619);b=Math.imul(b^v,2246822507);b^=b>>>13;}
    return 's1-'+s.length.toString(36)+'-'+(a>>>0).toString(16).padStart(8,'0')+(b>>>0).toString(16).padStart(8,'0');
  };
  function getRoot(source){
    if(source===undefined){
      if(!root)no('画布尚未就绪。');
      const copy=root.cloneNode(true);
      for(const n of copy.querySelectorAll('[data-sketch-select]'))n.removeAttribute('data-sketch-select');
      return copy;
    }
    if(typeof source!=='string'||source.length>svgLimit||bytes(source)>svgLimit)no('需要符合画布大小限制的 SVG 字符串。');
    const pp=cleaned(source);
    if(pp.stripped)no('原始 SVG 有会被过滤的内容；请先在画板查看导入诊断并导出一份干净副本。');
    return pp.r;
  }
  function index(r){
    const all=nodesIn(r),counts=new Map();
    for(const n of all)if(n.hasAttribute('id'))counts.set(n.id,(counts.get(n.id)||0)+1);
    const map=new Map(),reverse=new Map();let i=0;
    for(const n of all)if(n!==r&&drawable(n)){
      const k=idOK.test(n.id)&&counts.get(n.id)===1?n.id:'@'+(++i);
      map.set(k,n);reverse.set(n,k);
    }
    return {all,map,reverse,counts};
  }
  const contract={
    schema:SCHEMA,base:'照抄本文件 base；画布修改后必须重新取任务单',ops:{
      set:{op:'set',id:'现有节点引用',attrs:'同类型的几何参数、fill/stroke（#RGB、#RRGGBB 或 none）、stroke-width、opacity；值必须是数字／指定色值'},
      add:{op:'add',id:'新的唯一 ID',tag:creatable,attrs:'见 geometry；text 类型另传 text 字符串；允许 parent 指向 g，否则加入画布顶层'},
      connect:{op:'connect',id:'新的唯一 ID',from:'顶层节点引用',to:'另一个顶层节点引用'},
      remove:{op:'remove',id:'节点引用；删除有连线的端点前，须显式删除关联线；删除整组包含其子项'}
    },geometry:geom,
    instructions:[
      '只返回一个 JSON 对象 {schema,base,ops}，不要带 Markdown；按数组顺序执行。不得自己生成或修改 base。',
      '对已有节点照抄 nodes[].id（@数字 是本任务单里的匿名图元引用）。新增 id 要唯一、以字母/汉字/下划线开头，最多 64 字符。',
      '几何、字号、透明度、线宽用 JSON 数字，不附 px；矩形须有 width/height，圆须有 r，椭圆须有 rx/ry，线须有 x1/y1/x2/y2；文字须有 text。',
      '建议为每个流程节点新增一个顶层 g，再在它下面用 parent 放置 rect 与 text，最后 connect 两个顶层 g。只在证据足够时才显式 remove；锁定图层保持不动。'
    ],
    exampleOps:[
      {op:'add',id:'control',tag:'g'},
      {op:'add',id:'control_box',tag:'rect',parent:'control',attrs:{x:220,y:45,width:140,height:65,rx:12,fill:'#cde8dc'}},
      {op:'add',id:'control_text',tag:'text',parent:'control',attrs:{x:235,y:84,'font-size':18},text:'对照组'}
    ]
  };
  function brief(source){
    const r=getRoot(source), idx=index(r), before=serial(r);
    return {schema:'svg-sketch/structure-brief-v1',base:baseCode(before),viewBox:r.getAttribute('viewBox'),limits,
      format:contract,nodes:[...idx.map].map(([id,n])=>{
        const attrs={};for(const k of geom[n.localName].concat(paints))if(n.style.getPropertyValue(k)||n.hasAttribute(k))attrs[k]=n.style.getPropertyValue(k)||n.getAttribute(k);
        const z={id,tag:n.localName,parent:idx.reverse.get(n.parentElement)||null,locked:locked(n),attrs};
        const label=n.getAttribute(rootLabelAttr)||n.getAttribute('data-sketch-label-default');if(label)z.name=label.slice(0,100);
        if(n.localName==='text')z.text=n.textContent.slice(0,120);
        if(isLink(n)){z.kind='connector';z.from=n.getAttribute(linkFrom);z.to=n.getAttribute(linkTo);}
        if(n.hasAttribute(keyAttr))z.endpointKey=n.getAttribute(keyAttr);
        if(isLabel(n))z.kind='connector-label';if(captionGroup(n))z.kind='caption-group';if(captionGroup(n.parentElement))z.kind=boundCaption(n)?'bound-caption':'bound-frame';
        return z;
      })};
  }
  function readPlan(raw){
    const s=typeof raw==='string'?raw:JSON.stringify(raw);
    if(typeof s!=='string'||s.length>MAX_BYTES||bytes(s)>MAX_BYTES)no('方案上限为 128 KiB。');
    let p;try{p=JSON.parse(s);}catch{no('JSON 格式不正确。只粘贴一个方案对象。');}
    guard(p,['schema','base','ops']);
    if(p.schema!==SCHEMA)no('结构方案协议版本不匹配。');
    if(typeof p.base!=='string'||!Array.isArray(p.ops)||p.ops.length<1||p.ops.length>MAX_OPS)no('需要 base 和 1 至 '+MAX_OPS+' 项操作。');
    return p;
  }
  function attrValues(tag,obj){
    if(!plain(obj))no('attrs 须为普通 JSON 对象。');
    const keys=geom[tag].concat(paints);const entries=Object.entries(obj);if(!entries.length)no('attrs 不能为空。');
    for(const [k,v] of entries){
      if(!keys.includes(k))no(tag+' 不支持属性 '+k+'。');
      if(k==='fill'||k==='stroke'){
        if(typeof v!=='string'||! /^(?:none|#[\da-f]{3}|#[\da-f]{6})$/i.test(v))no(k+' 只允许 #RGB、#RRGGBB 或 none。');
      }else{
        if(typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>limits.coordinateMagnitude)no(k+' 必须为范围内的有限数字。');
        if(['width','height','r','font-size'].includes(k)&&v<=0)no(k+' 必须大于 0。');
        if((k==='rx'||k==='ry')&&(v<0||tag==='ellipse'&&v===0))no(k+' 半径不在范围内。');
        if(k==='opacity'&&(v<0||v>1))no('opacity 只允许 0 至 1。');
        if(k==='stroke-width'&&(v<0||v>1024))no('stroke-width 只允许 0 至 1024。');
        if(k==='font-size'&&v>2048)no('font-size 不能超过 2048。');
      }
    }
    return entries;
  }
  const reqDims={rect:['width','height'],circle:['r'],ellipse:['rx','ry'],line:['x1','y1','x2','y2']};
  const relation=(a,b)=>a===b||a.contains(b)||b.contains(a);
  function liveKeys(r){const map=new Map(),used=new Set();
    for(const n of r.querySelectorAll('[data-sketch-node]')){const k=n.getAttribute(keyAttr);used.add(k);map.set(k,map.has(k)?null:n);}
    for(const p of r.querySelectorAll('path[data-sketch-connector="1"]')){used.add(p.getAttribute(linkFrom));used.add(p.getAttribute(linkTo));}
    return {map,used};
  }
  function protectedChange(r,n){
    if(locked(n)||blockedSubtree(n))no('图层或其子项已锁定。');
    const reg=liveKeys(r),lockedLabels=new Set([...r.querySelectorAll('text[data-sketch-link-label]')].filter(locked).map(x=>x.getAttribute(linkLabel)));
    for(const p of r.querySelectorAll('path[data-sketch-connector="1"]')){
      const a=reg.map.get(p.getAttribute(linkFrom)),b=reg.map.get(p.getAttribute(linkTo));
      if((a&&relation(a,n)||b&&relation(b,n))&&(locked(p)||lockedLabels.has(p.id)))no('这项变更会移动一个已锁定的连接线或标签。');
    }
  }
  function extraReference(r,target,skip){
    const ids=new Set(nodesIn(target).map(n=>n.id).filter(Boolean));
    if(!ids.size)return false;
    for(const n of r.querySelectorAll('*')){
      if(target.contains(n)||skip.has(n))continue;
      for(const a of n.attributes){
        const v=a.value.trim();
        if(a.localName==='href'&&v.startsWith('#')&&ids.has(v.slice(1)))return true;
        if(/url\(/i.test(v)){for(const m of v.matchAll(/url\(\s*["']?#([^"')\s]+)["']?\s*\)/ig))if(ids.has(m[1]))return true;}
      }
    }
    return false;
  }
  const captionGroup=n=>n?.localName==='g'&&n.getAttribute('data-sketch-caption-group')==='1';
  const boundCaption=n=>n?.localName==='text'&&n.getAttribute('data-sketch-caption')==='1'&&captionGroup(n.parentElement);
  function routeResult(r,fresh,requestedGroups){
    const groups=new Set([...requestedGroups].filter(g=>r.contains(g)));
    const hasLinks=!!r.querySelector('path[data-sketch-connector="1"]');
    if(!hasLinks&&!groups.size)return [];
    if(hasLinks&&typeof globalThis.sketchRouteOn!=='function')no('连接线测量模块尚未就绪。');
    if(groups.size&&typeof globalThis.sketchSyncCaptionsOn!=='function')no('绑定标题测量模块尚未就绪。');
    const host=document.createElement('div');
    host.setAttribute('aria-hidden','true');host.inert=true;
    const vb=r.viewBox.baseVal;
    const width=vb.width>0?Math.min(2048,Math.max(1,vb.width)):760,
          height=vb.height>0?Math.min(2048,Math.max(1,vb.height)):460;
    Object.assign(host.style,{position:'fixed',left:'-20000px',top:'0',width:width+'px',height:height+'px',pointerEvents:'none',opacity:'0',overflow:'hidden'});
    const box=host.attachShadow({mode:'closed'});box.append(r);document.body.append(host);
    try{
      const tracked=[],changed=[];
      for(const n of r.querySelectorAll('path[data-sketch-connector="1"],text[data-sketch-link-label]')){
        const keys=isLink(n)?['d']:['x','y'];tracked.push([n,keys.map(k=>[k,n.getAttribute(k)])]);
      }
      if(groups.size){
        const beforeCaps=[...groups].map(g=>g.children[1]).filter(boundCaption).map(t=>[t,serial(t)]);
        globalThis.sketchSyncCaptionsOn(r,groups);
        for(const [t,was] of beforeCaps)if(serial(t)!==was)changed.push(t);
      }
      if(hasLinks)globalThis.sketchRouteOn(r);
      for(const [n,attrs] of tracked){
        const delta=attrs.filter(([k,v])=>n.getAttribute(k)!==v);
        if(locked(n)){for(const [k,v] of delta){if(v===null)n.removeAttribute(k);else n.setAttribute(k,v);}}
        else if(delta.length&&!fresh.includes(n))changed.push(n);
      }
      for(const p of fresh)if(r.contains(p)&&!p.getAttribute('d'))no('无法为新连接线测量两个端点：请检查可见性、尺寸和位置。');
      return changed;
    }finally{r.remove();host.remove();}
  }
  const specs={set:['op','id','attrs'],add:['op','id','tag','attrs','parent','text'],remove:['op','id'],connect:['op','id','from','to']};
  function execute(raw,source){
    const p=readPlan(raw),r=getRoot(source),before=serial(r);
    if(baseCode(before)!==p.base)no('画布已改变或方案属于另一张图。请重新生成任务单。');
    const idx=index(r),diff=[],fresh=[],captionGroups=new Set();
    const ref=id=>{if(!refOK(id))no('无效节点引用。');const n=idx.map.get(id);if(!n||!r.contains(n))no('不存在节点 '+id+' 或已被前序操作删除。');return n;};
    const available=id=>{if(typeof id!=='string'||!idOK.test(id)||idx.counts.has(id)||idx.map.has(id))no('新 id 无效或已被使用：'+String(id).slice(0,65));};
    function add(n,id,parent){n.id=id;parent.append(n);idx.map.set(id,n);idx.reverse.set(n,id);idx.counts.set(id,1);}
    function entry(op,id,description){diff.push({op,id,description});}
    function put(n,k,v){if(n.style.getPropertyValue(k)){n.style.removeProperty(k);if(!n.style.cssText)n.removeAttribute('style');}n.setAttribute(k,String(v));}
    for(const [position,o] of p.ops.entries())try{
      if(!plain(o)||typeof o.op!=='string'||!own(specs,o.op))no('未知操作。');
      guard(o,specs[o.op]);
      if(o.op==='set'){
        const n=ref(o.id);protectedChange(r,n);if(isLink(n)||isLabel(n))no('随动连接线及标签的几何由画板维护。');
        const delta=[];for(const [k,v] of attrValues(n.localName,o.attrs)){
          const old=n.style.getPropertyValue(k)||n.getAttribute(k),val=String(v);
          if(old!==val){
            if(boundCaption(n)&&(k==='x'||k==='y'))no('绑定标题随外框定位；请改外框的几何属性。');
            if(captionGroup(n.parentElement)&&n===n.parentElement.firstElementChild&&['x','y','cx','cy','width','height','r','rx','ry'].includes(k)){
              const t=n.parentElement.children[1];if(!boundCaption(t))no('绑定标题组结构不完整，不能单独改外框。');
              if(locked(t)||blockedSubtree(t))no('外框变化会移动已锁定的标题。');
              captionGroups.add(n.parentElement);
            }
            put(n,k,v);delta.push(k+': '+(old??'默认')+' → '+val);}
        }
        if(delta.length)entry('set',o.id,delta.join('； '));
      }else if(o.op==='add'){
        available(o.id);
        if(!creatable.includes(o.tag))no('仅能创建 '+creatable.join('、')+'。');
        const parent=own(o,'parent')?ref(o.parent):r;
        if(parent!==r&&parent.localName!=='g')no('父对象必须是组。');
        if(captionGroup(parent))no('不能向绑定标题组直接添子项。请在外层新建普通组。');if(locked(parent))no('不能加入已锁定图层。');
        if(parent!==r)protectedChange(r,parent);
        if(own(o,'text')&&(o.tag!=='text'||!textOK(o.text)))no('text 字段仅用于文字，最多 512 个字符。');
        if(o.tag==='text'&&(!textOK(o.text)||!o.text.trim()))no('请为文字提供非空 text。');
        const attrs=own(o,'attrs')?o.attrs:{};
        if(!plain(attrs))no('attrs 须为普通 JSON 对象。');
        const entries=Object.keys(attrs).length?attrValues(o.tag,attrs):[];
        for(const k of reqDims[o.tag]||[])if(!own(attrs,k))no(o.tag+' 缺少 '+k+'。');
        if(o.tag==='line'&&attrs.x1===attrs.x2&&attrs.y1===attrs.y2)no('线段两端不能重合。');
        const n=make(r,o.tag);
        if(o.tag==='line'){n.setAttribute('stroke','#296b56');n.setAttribute('stroke-width','2');}
        if(o.tag==='rect'||o.tag==='circle'||o.tag==='ellipse')n.setAttribute('fill','#cde8dc');
        for(const [k,v] of entries)put(n,k,v);
        if(o.tag==='text')n.textContent=o.text;
        add(n,o.id,parent);
        entry('add',o.id,'新建 '+o.tag+(o.parent?' → '+o.parent:'（顶层）')+(o.tag==='text'?' · '+o.text:'')+(entries.length?' · '+entries.map(([k,v])=>k+'='+v).join(', '):''));
      }else if(o.op==='connect'){
        available(o.id);
        const a=ref(o.from),b=ref(o.to);if(a===b||a.parentElement!==r||b.parentElement!==r||isLink(a)||isLink(b)||isLabel(a)||isLabel(b))no('请选两个不同的顶层图元或组作为端点。');
        if(locked(a)||locked(b)||blockedSubtree(a)||blockedSubtree(b)||locked(r))no('连接线不能改动锁定端点。');
        const reg=liveKeys(r);
        let seq=1;const endpoint=n=>{
          if(n.hasAttribute(keyAttr)){const k=n.getAttribute(keyAttr);if(!validKey.test(k)||reg.map.get(k)!==n)no('端点已有无效或不唯一的连接编号。');return k;}
          while(reg.used.has('sn-'+seq))seq++;const k='sn-'+seq++;reg.used.add(k);reg.map.set(k,n);n.setAttribute(keyAttr,k);return k;
        };
        const path=make(r,'path');path.setAttribute('data-sketch-connector','1');path.setAttribute(linkFrom,endpoint(a));path.setAttribute(linkTo,endpoint(b));path.setAttribute('fill','#296b56');path.setAttribute('stroke','none');
        add(path,o.id,r);fresh.push(path);entry('connect',o.id,'连接 '+o.from+' → '+o.to);
      }else if(o.op==='remove'){
        const n=ref(o.id);protectedChange(r,n);
        if(captionGroup(n.parentElement))no('不能单独删除绑定的外框或标题。请显式引用整个组。');
        const nodes=nodesIn(n),keys=new Set(nodes.filter(x=>x.hasAttribute(keyAttr)).map(x=>x.getAttribute(keyAttr)));
        const links=[...r.querySelectorAll('path[data-sketch-connector="1"]')];
        if(links.some(l=>!n.contains(l)&&(keys.has(l.getAttribute(linkFrom))||keys.has(l.getAttribute(linkTo)))))no('该对象仍连接其他图元，请在前序操作中显式移除关联线。');
        const related=new Set(nodes.filter(isLink).map(x=>x.id).filter(Boolean));
        const labels=new Set([...r.querySelectorAll('text[data-sketch-link-label]')].filter(x=>!n.contains(x)&&related.has(x.getAttribute(linkLabel))));
        if(extraReference(r,n,labels))no('其他图元仍引用本对象或它的子项，不能删除。');
        for(const t of labels){protectedChange(r,t);if(extraReference(r,t,new Set([n])))no('其他图元仍引用连接线标签。');}
        for(const t of labels){entry('remove',idx.reverse.get(t)||t.id,'随连接线移除对应标签');t.remove();}
        entry('remove',o.id,'移除 '+n.localName+(nodes.length>1?'（含 '+(nodes.length-1)+' 个子项）':''));n.remove();
      }
      if(r.querySelectorAll('*').length+1>MAX_EL)no('超出画布元素上限。');
    }catch(e){no('第 '+(position+1)+' 项：'+e.message);}
    if(!diff.length)no('没有实际改动。');
    for(const n of routeResult(r,fresh,captionGroups))entry(boundCaption(n)?'caption':'route',idx.reverse.get(n)||n.id,boundCaption(n)?'随外框更新标题位置':isLink(n)?'端点变化后同步连接线路径':'随连接线更新标签坐标');
    const after=serial(r);
    if(before===after)no('没有实际改动。');
    if(after.length>svgLimit||bytes(after)>svgLimit)no('结果超过画布文件大小上限。');
    return {ok:true,before,after,diff};
  }
  const safe=(fn)=>{try{return fn();}catch(e){return {ok:false,error:String(e.message||e)};}};
  function apply(raw){return safe(()=>{
    const result=execute(raw);if(current()!==result.before)no('画布已发生变化，取消应用。');
    const pp=cleaned(result.after);if(pp.stripped)no('写入前的独立 SVG 复检未通过。');
    install(result.after,base,true,pp);notify('已应用 '+result.diff.length+' 处结构修改，可一次撤销。');return result;
  });}
  const api=Object.freeze({brief,preview:(p,s)=>safe(()=>execute(p,s)),apply});
  globalThis.sketchStructure=api;
  const nav=document.getElementById('agent-batch')?.parentElement||document.querySelector('header nav');
  if(!nav)return;
  const launcher=document.createElement('button');launcher.type='button';launcher.id='agent-structure';launcher.textContent='Agent 搭图';launcher.title='离线创建图元、修改几何和连线';nav.append(launcher);
  const dialog=document.createElement('dialog');dialog.id='structure-dialog';dialog.setAttribute('aria-labelledby','structure-title');
  dialog.innerHTML=[
    '<header class="as-head"><div><small>离线协作 · 所有改动先预览</small><h2 id="structure-title">Agent 搭图</h2></div><button type="button" id="as-close">关闭</button></header>',
    '<section class="as-body"><p>让 Agent 整理尺寸、新建对照组、连接流程。用 JSON 文件往返，不用 API Key，不会上传画布。</p>',
    '<section><h3>1. 把画布任务单交给 Agent</h3><label for="as-goal">你想画什么？（选填）</label><input id="as-goal" maxlength="500" placeholder="例如：新增一个对照组，并把两个组连起来">',
    '<div class="as-row"><button id="as-download" type="button">下载任务单 JSON</button><button id="as-copy" type="button">复制任务单</button></div>',
    '<small>任务单包含本图的图层名称、短文本、几何和样式，不含矢量路径或内嵌图片。文件仅保存到本机。</small></section>',
    '<section><h3>2. 导入 Agent 返回的方案</h3><div class="as-row"><button id="as-import" type="button">打开方案 JSON</button><input type="file" accept=".json,application/json" id="as-file" hidden><button id="as-example" type="button">试用「两组对照」示例</button></div>',
    '<label for="as-code">也可直接粘贴 JSON</label><textarea id="as-code" spellcheck="false" rows="5" placeholder="在这里粘贴 { schema, base, ops } 方案"></textarea>',
    '<div class="as-row"><button type="button" id="as-preview">预览改动</button></div></section>',
    '<section id="as-review" hidden><h3>3. 核对前后对比</h3><div class="as-pair"><figure><figcaption>当前</figcaption><img id="as-before" alt="当前 SVG"></figure><figure><figcaption>修改后</figcaption><img id="as-after" alt="应用后的 SVG"></figure></div><ol id="as-diff"></ol></section>',
    '<p id="as-status" role="status" aria-live="polite"></p></section>',
    '<footer><small>仅点应用才会修改；整份方案可一次撤销。</small><button id="as-apply" type="button" class="primary" disabled>应用整份方案</button></footer>'
  ].join('');
  document.body.append(dialog);
  const get=id=>dialog.querySelector('#as-'+id),code=get('code'),status=get('status');code.maxLength=MAX_BYTES+1;
  let offered=null,opened=null,pendingFile=0,urls=[];
  function clear(){pendingFile++;offered=null;get('review').hidden=true;get('apply').disabled=true;get('diff').replaceChildren();for(const k of ['before','after'])get(k).removeAttribute('src');urls.forEach(u=>URL.revokeObjectURL(u));urls=[];}
  const feedback=(text,err=false)=>{status.textContent=text;status.classList.toggle('as-error',err);};
  function live(){if(!opened||opened.r!==root||opened.text!==current())no('原画布已改变或已被替换；请关闭并重新打开，重新取任务单。');}
  function manifest(){live();const goal=get('goal').value.trim();return JSON.stringify({...brief(),...(goal?{goal}:{})},null,2);}
  function saveJSON(contents,name){const url=URL.createObjectURL(new Blob([contents],{type:'application/json;charset=utf-8'}));const a=document.createElement('a');a.download=name;a.href=url;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
  function previewUI(){
    clear();try{
      live();const result=api.preview(code.value);if(!result.ok)no(result.error);
      offered={raw:code.value,before:result.before};
      for(const k of ['before','after']){const url=URL.createObjectURL(new Blob([result[k]],{type:'image/svg+xml;charset=utf-8'}));urls.push(url);get(k).src=url;}
      const f=document.createDocumentFragment();
      for(const item of result.diff){const li=document.createElement('li');li.textContent=item.id+' · '+item.description;f.append(li);}
      get('diff').replaceChildren(f);get('review').hidden=false;get('apply').disabled=false;
      feedback('有 '+result.diff.length+' 项改动，当前画布未变。');
    }catch(e){feedback(e.message,true);}
  }
  launcher.addEventListener('click',()=>{try{clear();opened={r:root,text:current()};code.value='';get('goal').value='';feedback('可先试用示例，查看 Agent 能做什么。');dialog.showModal();}catch(e){notify(e.message);}});
  get('close').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{clear();opened=null;});
  get('download').addEventListener('click',()=>{try{saveJSON(manifest(),'SVG-搭图任务单.json');feedback('任务单已交给下载；原图没有写入文件。');}catch(e){feedback(e.message,true);}});
  get('copy').addEventListener('click',async()=>{try{
    const body=manifest();if(!navigator.clipboard?.writeText)no('此环境不能直接复制；请点「下载任务单 JSON」。');
    await navigator.clipboard.writeText(body);feedback('任务单已复制；未发送给任何服务。');
  }catch(e){feedback(e.message||'复制未成功，请下载任务单。',true);}});
  code.addEventListener('input',()=>{clear();feedback('方案已修改，请重新预览。');});
  get('import').addEventListener('click',()=>{get('file').value='';get('file').click();});
  get('file').addEventListener('change',async()=>{
    const file=get('file').files[0];if(!file)return;clear();const token=pendingFile;
    try{live();if(file.size>MAX_BYTES)no('方案上限为 128 KiB。');const body=await file.text();if(token!==pendingFile||!dialog.open)return;code.value=body;previewUI();}
    catch(e){if(token===pendingFile)feedback(e.message,true);}
  });
  get('example').addEventListener('click',()=>{
    try{clear();live();const r=root.viewBox.baseVal,w=r.width||640,h=r.height||400,x=r.x||0,y=r.y||0;
      const ids=new Set(Array.from(root.querySelectorAll('[id]'),n=>n.id));const next=base=>{let id=base,i=1;while(ids.has(id))id=base+'_'+(i++);ids.add(id);return id;};
      const ops=[],unit=Math.min(w,h);
      function group(id,label,rx,color){
        const gx=+(x+rx*w).toFixed(2),gy=+(y+h*.38).toFixed(2),ww=+(w*.23).toFixed(2),hh=+(h*.17).toFixed(2);
        ops.push({op:'add',id,tag:'g'},{op:'add',id:next(id+'_box'),tag:'rect',parent:id,attrs:{x:gx,y:gy,width:Math.max(.01,ww),height:Math.max(.01,hh),rx:+(unit*.018).toFixed(2),fill:color}});
        ops.push({op:'add',id:next(id+'_text'),tag:'text',parent:id,text:label,attrs:{x:+(gx+ww*.13).toFixed(2),y:+(gy+hh*.60).toFixed(2),'font-size':Math.max(.01,+(unit*.038).toFixed(2)),fill:'#203a32'}});
      }
      const a=next('group_A'),b=next('group_B');group(a,'实验组',.16,'#cde8dc');group(b,'对照组',.63,'#f6dfb9');ops.push({op:'connect',id:next('group_link'),from:a,to:b});
      code.value=JSON.stringify({schema:SCHEMA,base:baseCode(opened.text),ops},null,2);previewUI();
    }catch(e){feedback(e.message,true);}
  });
  get('preview').addEventListener('click',previewUI);
  get('apply').addEventListener('click',()=>{try{
    live();if(!offered||offered.raw!==code.value||offered.before!==current())no('原图或方案已改变，请重新预览。');
    const result=api.apply(offered.raw);if(!result.ok)no(result.error);dialog.close();
  }catch(e){clear();feedback(e.message,true);}});
})();
