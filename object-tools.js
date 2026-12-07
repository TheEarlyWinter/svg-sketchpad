/* Object editing. All visual controls live in HTML, outside the serialized SVG. */
;(() => {
'use strict';
const stage=$('stage'), tree=$('layers'), inspector=$('fields'), covered='defs,clipPath,mask,marker,symbol,pattern,filter';
const LOCK='data-sketch-locked', HIDDEN='data-sketch-hidden', linkBits='[data-sketch-node],[data-sketch-connector],[data-sketch-link-label]';
const shapes=new Set('g path rect circle ellipse line polyline polygon text use image'.split(' '));
const html=(tag,cls)=>{const e=document.createElement(tag);if(cls)e.className=cls;return e};
const btn=(id,text,fn,title=text)=>{const b=html('button');b.type='button';if(id)b.id=id;b.textContent=text;b.title=title;b.setAttribute('aria-label',title);if(fn)b.onclick=fn;return b};
const fail=msg=>{throw Error(msg)}, warn=fn=>{try{return fn()}catch(e){notify(e.message||'无法完成操作。');return false}};
const check=(c,m)=>c||fail(m), val=n=>Number.isFinite(n)&&Math.abs(n)<1e12, fmt=x=>String(Math.abs(x)<1e-10?0:Number(x.toPrecision(12)));
const localTree=n=>!!(n&&n!==root&&root?.contains(n)&&!n.closest(covered));
const locked=n=>!!(n?.closest?.('['+LOCK+'="1"]')||n?.querySelector?.('['+LOCK+'="1"]'));
function hidden(n){
 for(let p=n;p&&p!==root;p=p.parentElement){
  if(p.getAttribute(HIDDEN)==='1'||(p.style?.display||p.getAttribute('display'))==='none')return true;
 }
 return false;
}
const blocked=n=>locked(n)||hidden(n);
globalThis.sketchObjectPickBlocked=blocked;
globalThis.sketchObjectIsLocked=locked;
const inMain=n=>localTree(n)&&shapes.has(n.localName);
const attached=n=>!!(n?.matches?.(linkBits)||n?.querySelector?.(linkBits));
const bound=n=>!!(globalThis.sketchIsConnector?.(n)||n?.hasAttribute?.('data-sketch-link-label'));
const guard=n=>{check(inMain(n)&&!blocked(n),'这个对象已锁定、隐藏或不支持此操作。');return n};
const geomOK=n=>inMain(n)&&!blocked(n)&&!bound(n)&&!globalThis.sketch14CaptionText?.(n);
const allEl=n=>[n,...n.querySelectorAll('*')];
const members=()=>{const a=globalThis.sketchLayoutMembers?.()||[];return a.length>1?a:(selected?[selected]:[])};
const atomic=ns=>[...new Set(ns.map(n=>globalThis.sketch14Atomic?.(n)||n))];
const sortDom=ns=>Array.from(ns).sort((a,b)=>a===b?0:((a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING)?-1:1));
const sing=n=>{globalThis.sketchLayoutReset?.();select(n);schedule()};
function commit(before,selectedAfter,message){if(selectedAfter!==undefined)sing(selectedAfter);snap(before);refresh();schedule();notify(message)}
function mm(m){check(m&&[m.a,m.b,m.c,m.d,m.e,m.f].every(val),'坐标或变换无法表示。');return new DOMMatrix([m.a,m.b,m.c,m.d,m.e,m.f])}
function inv(m){return mm(mm(m).inverse())}
const pt=(m,x,y)=>new DOMPoint(x,y).matrixTransform(m);
function asMatrix(n){return mm(inv(n.parentElement.getScreenCTM()).multiply(mm(n.getScreenCTM())))}
function matStr(m){return 'matrix('+[m.a,m.b,m.c,m.d,m.e,m.f].map(fmt).join(' ')+')'}
function setMatrix(n,m){m=mm(m);if(m.isIdentity)n.removeAttribute('transform');else n.setAttribute('transform',matStr(m))}
function geo(n){
 check(geomOK(n),'自动连接线、锁定对象和文字片段不单独变换。');
 const b=n.getBBox(), m=asMatrix(n), sm=mm(n.getScreenCTM()), sx=Math.hypot(m.a,m.b),sy=Math.hypot(m.c,m.d);
 check([b.x,b.y,b.width,b.height,sx,sy].every(val)&&sx>1e-9&&sy>1e-9,'无法计算对象尺寸。');inv(sm);
 return {b,m,sm,sx,sy,pos:pt(m,b.x,b.y),angle:Math.atan2(m.b,m.a)*180/Math.PI};
}
const nativeBox=n=>['rect','image','ellipse','circle'].includes(n.localName);
function setBox(n,x,y,w,h){
 check([x,y,w,h].every(val)&&w>0&&h>0,'宽和高必须大于零。');
 const map=n.localName==='circle'?{cx:x+w/2,cy:y+h/2,r:w/2}:n.localName==='ellipse'?{cx:x+w/2,cy:y+h/2,rx:w/2,ry:h/2}:{x,y,width:w,height:h};
 for(const [k,v] of Object.entries(map))n.setAttribute(k,fmt(v));
}
const scaleAbout=(m,x,y,sx,sy)=>mm(m.translate(x,y).scale(sx,sy).translate(-x,-y));
function rotate(n,g,delta){
 const c=pt(g.m,g.b.x+g.b.width/2,g.b.y+g.b.height/2);
 setMatrix(n,new DOMMatrix().translate(c.x,c.y).rotate(delta).translate(-c.x,-c.y).multiply(g.m));
}
function change(n,k,num){
 guard(n);check(val(num),'请输入有效数值。');
 const g=geo(n),b=g.b,p=g.pos,old=current();
 if(k==='angle'){if(Math.abs(num-g.angle)<1e-8)return;rotate(n,g,num-g.angle)}
 else if(k==='opacity'){check(num>=0&&num<=1,'透明度只能是 0 到 1。');n.style.removeProperty('opacity');if(!n.style.length)n.removeAttribute('style');n.setAttribute('opacity',fmt(num))}
 else if(k==='rx'){check(n.localName==='rect'&&num>=0,'圆角应为非负值。');n.setAttribute('rx',fmt(num))}
 else if(k==='x'||k==='y'){
  const dx=k==='x'?num-p.x:0,dy=k==='y'?num-p.y:0;if(Math.abs(dx)+Math.abs(dy)<1e-8)return;
  if(nativeBox(n)&&g.m.isIdentity&&b.width>0&&b.height>0)setBox(n,b.x+dx,b.y+dy,b.width,b.height);
  else setMatrix(n,new DOMMatrix().translate(dx,dy).multiply(g.m));
 }else{
  const x=k==='width',size=x?g.sx*b.width:g.sy*b.height;check(size>1e-9&&num>0,'尺寸必须大于零；退化线段不能沿零宽方向缩放。');
  const ratio=num/size;if(Math.abs(ratio-1)<1e-10)return;
  const both=n.localName==='circle',sx=x||both?ratio:1,sy=!x||both?ratio:1;
  if(nativeBox(n)&&b.width>0&&b.height>0)setBox(n,b.x,b.y,b.width*sx,b.height*sy);
  else setMatrix(n,scaleAbout(g.m,b.x,b.y,sx,sy));
 }
 commit(old,undefined,'已更新对象几何属性，可撤销。');
}
const vals={x:'X',y:'Y',width:'宽',height:'高',angle:'旋转 °',rx:'圆角 rx',opacity:'透明度 0–1'};
function form(n,p){
 if(!geomOK(n))return;
 let g;try{g=geo(n)}catch{return}
 const v={x:g.pos.x,y:g.pos.y,width:g.b.width*g.sx,height:g.b.height*g.sy,angle:g.angle,rx:n.rx?.baseVal?.value??0,opacity:Number(getComputedStyle(n).opacity)},
  d=html('details','obj-geometry');d.id='obj-geometry';d.open=geomOpen;d.ontoggle=()=>{geomOpen=d.open};
 const s=html('summary');s.textContent='坐标与变换';d.append(s);
 const grid=html('div','obj-numbers');
 for(const k of Object.keys(vals)){
  if(k==='rx'&&n.localName!=='rect')continue;
  const l=html('label'),i=html('input');l.textContent=vals[k];i.type='number';i.step='any';i.id='obj-'+k;i.value=String(Number(v[k].toFixed(5)));
  if(['width','height'].includes(k)&&v[k]<1e-9)i.disabled=true;
  if(k==='opacity'){i.min='0';i.max='1'}if(['rx','width','height'].includes(k))i.min='0';
  const save=()=>{if(selected!==n||!root.contains(n))return;warn(()=>{check(i.value!==''&&i.validity.valid,'请输入范围内的数值。');change(n,k,i.valueAsNumber)});if(i.isConnected&&!i.validity.valid)i.value=String(Number(v[k].toFixed(5)))};
  i.onchange=save;i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();i.blur()}};l.append(i);grid.append(l);
 }
 d.append(grid);const tip=html('small');tip.textContent='X/Y 是局部包围框左上角在父组中的位置；宽高沿对象方向，圆保持正圆。';d.append(tip);p.append(d);
}
let geomOpen=true;
globalThis.sketchObjectFields=form;

// App-local clipboard: keeps sanitized DOM only. No external clipboard access; IDs, URLs and node keys never collide.
let clip=null, serial=0;
function planCopy(ns){
 ns=sortDom(atomic(ns));check(ns.length,'请先选择对象。');ns.forEach(guard);
 const parent=ns[0].parentElement;check(ns.every(n=>n.parentElement===parent),'跨父组复制可能改变继承样式；请分组复制。');
 const keys=new Set(ns.flatMap(n=>allEl(n).map(v=>v.getAttribute('data-sketch-node')).filter(Boolean)));
 const ids=new Set(ns.flatMap(n=>allEl(n).map(v=>v.id).filter(Boolean)));
 for(const n of ns)for(const e of allEl(n)){
  if(e.hasAttribute('data-sketch-connector'))check(keys.has(e.getAttribute('data-sketch-from'))&&keys.has(e.getAttribute('data-sketch-to')),'请同时选择连接线和它的两个端点，或仅复制普通节点。');
  if(e.hasAttribute('data-sketch-link-label'))check(ids.has(e.getAttribute('data-sketch-link-label')),'绑定标签不能脱离其连接线复制。');
 }
 return {doc:root,parent,after:ns[ns.length-1],nodes:ns.map(n=>n.cloneNode(true))};
}
function pastePlan(c){
 check(c&&c.doc===root&&root.contains(c.parent),'没有当前画布的副本；请在此画布重新复制。');
 check(c.parent===root||!c.parent.closest('['+LOCK+'="1"],['+HIDDEN+'="1"]'),'粘贴位置已受保护。');
 const nodes=c.nodes.map(n=>n.cloneNode(true)), flat=nodes.flatMap(allEl), all=[root,...root.querySelectorAll('*')];
 check(all.length+flat.length<=globalThis.sketchNodeLimit,'复制后将超过画布元素上限。');
 const occupied=new Set(all.map(n=>n.id).filter(Boolean)), usedKeys=new Set(all.map(n=>n.getAttribute('data-sketch-node')).filter(Boolean));
 const counts=new Map();for(const el of all)if(el.id)counts.set(el.id,(counts.get(el.id)||0)+1); const idMap=new Map(),keyMap=new Map();let keySeq=0;
 for(const e of flat){
  if(e.id){const old=e.id;check(!idMap.has(old)&&counts.get(old)===1,'复制范围或画布含歧义 ID，请先修正。');let v;do{v='copy-'+(++serial)}while(occupied.has(v));occupied.add(v);idMap.set(old,v);e.id=v}
  if(e.hasAttribute('data-sketch-node')){const old=e.getAttribute('data-sketch-node');check(!keyMap.has(old),'复制范围含重复端点编号。');let v;do{v='sn-'+(++keySeq)}while(usedKeys.has(v));usedKeys.add(v);keyMap.set(old,v);e.setAttribute('data-sketch-node',v)}
  e.removeAttribute('data-sketch-select');
 }
 for(const e of flat)for(const a of [...e.attributes]){
  if(a.localName==='id')continue;
  if(a.localName==='href'&&a.value.trim().startsWith('#')&&idMap.has(a.value.trim().slice(1)))a.value='#'+idMap.get(a.value.trim().slice(1));
  else if(a.name==='data-sketch-link-label'&&idMap.has(a.value))a.value=idMap.get(a.value);
  else if(['aria-labelledby','aria-describedby'].includes(a.name))a.value=a.value.split(/\s+/).map(v=>idMap.get(v)||v).join(' ');
  else if(['data-sketch-from','data-sketch-to'].includes(a.name)&&keyMap.has(a.value))a.value=keyMap.get(a.value);
  else if(/url\(/i.test(a.value))a.value=a.value.replace(/url\(\s*(["']?)#([^)'"\s]+)\1\s*\)/gi,(s,q,v)=>idMap.has(v)?'url('+q+'#'+idMap.get(v)+q+')':s);
 }
 const old=current(),extra=nodes.reduce((s,n)=>s+xml.serializeToString(n).length,0);check(old.length+extra+64<svgLimit,'复制后画布会超出可重新打开的大小上限。');
 const ref=c.after?.parentNode===c.parent?c.after.nextSibling:null;for(const n of nodes)c.parent.insertBefore(n,ref);
 commit(old,nodes.length===1?nodes[0]:null,'已原位复制 '+nodes.length+' 个对象；拖动可与原件分开。');if(nodes.length>1)globalThis.sketchObjectChooseMany?.(nodes);
}
function refTo(id,g){
 if(!id)return false;
 for(const n of [root,...root.querySelectorAll('*')]){if(n===g)continue;for(const a of n.attributes){if((a.localName==='href'&&a.value==='#'+id)||(['aria-labelledby','aria-describedby','data-sketch-link-label'].includes(a.name)&&a.value.split(/\s+/).includes(id)))return true;
  const refs=a.value.matchAll(/url\(\s*["']?#([^"'()\s]+)["']?\s*\)/gi);for(const m of refs)if(m[1]===id)return true;
 }}return false;
}
function group(ns){
 ns=sortDom(atomic(ns));check(ns.length>=2,'按住 Shift 选至少两个对象。');ns.forEach(guard);
 const parent=ns[0].parentElement;check(ns.every(n=>n.parentElement===parent&&!attached(n)),'仅能编组同一父组的普通对象；连接端点及绑定标签不移动。');
 const set=new Set(ns),siblings=[...parent.children],b=siblings.indexOf(ns[0]),e=siblings.indexOf(ns.at(-1));
 check(siblings.slice(b,e+1).every(n=>set.has(n)||!shape.has(n.localName)),'所选对象之间夹着其他图层。请先整理层级，避免编组改变遮挡关系。');
 check(root.querySelectorAll('*').length+2<=globalThis.sketchNodeLimit,'编组后会超出图层上限。');
 const old=current(),g=document.createElementNS(NS,'g');g.setAttribute('data-sketch-label','组合');g.setAttribute('data-sketch-editor-group','1');parent.insertBefore(g,ns[0]);ns.forEach(n=>g.append(n));commit(old,g,'已编成一组，原有引用和顺序保留。');
}
const safeGroupAttrs=new Set(['id','transform','data-sketch-label','data-sketch-label-default','data-sketch-select','data-sketch-locked','data-sketch-editor-group','xmlns']);
function cleanGroup(n){return n===root||(n?.localName==='g'&&[...n.attributes].every(a=>safeGroupAttrs.has(a.name)))}
function plainGroupPath(n,common){for(let p=n;p&&p!==common;p=p.parentElement)check(cleanGroup(p),'跨层级操作会改变继承样式、透明度或裁剪；已保留原状。')}
// Inheritable, static presentation can be carried to direct children. Never split
// group compositing: opacity, masks, clipping and filters must retain their group.
const inherited=new Set('fill fill-rule fill-opacity stroke stroke-opacity stroke-width stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset color font-family font-size font-weight font-style text-anchor dominant-baseline paint-order'.split(' '));
function carryStyle(g){
 const out=new Map(),collect=(k,v)=>{
  check(inherited.has(k)&&v&&!/(?:var\(|calc\(|inherit|unset|revert|currentcolor|context-(?:stroke|fill)|[0-9](?:em|ex|ch|rem|%)|\bbolder\b|\blighter\b)/i.test(v),'此组自带透明度、裁剪或相对样式，解组可能改变外观。请先简化组级效果。');
  out.set(k,v);
 };
 for(const a of g.attributes){if(safeGroupAttrs.has(a.name)||a.name==='style')continue;collect(a.name,a.value)}
 for(const k of g.style){const v=g.style.getPropertyValue(k);check(!g.style.getPropertyPriority(k),'组内含优先级样式，未拆分。');collect(k,v)}
 return out;
}
function carryPlan(children,carry){
 return children.map(c=>{
  const material=[];if(!carry.size)return material;
  for(const [k,v] of carry){
   const inline=c.style.getPropertyValue(k),own=(inline||c.getAttribute(k)||'').trim().toLowerCase();
   if(!own||own==='inherit'||own==='unset'){material.push([k,v,!!inline,c.style.getPropertyPriority(k)]);continue}
   if(k==='font-size'&&/em|ex|ch|%|smaller|larger|var\(|calc\(/i.test(own)){const px=getComputedStyle(c).fontSize;check(/^[\d.]+px$/.test(px),'不能安全展开相对字号。');material.push([k,px,!!inline,c.style.getPropertyPriority(k)])}
   if(k==='font-weight'&&/bolder|lighter/.test(own)){material.push([k,getComputedStyle(c).fontWeight,!!inline,c.style.getPropertyPriority(k)])}
  }
  return material;
 });
}
function ungroup(n){
 check(!globalThis.sketch14IsCaptionGroup?.(n),'形状和附着文字是一体的；请从属性面板移除标签后再解组。');
 guard(n);check(n.localName==='g'&&!attached(n)&&!refTo(n.id,n),'请选择没有外部引用或连接端点的普通组。');
 const carry=carryStyle(n);
 check([...n.childNodes].every(e=>e.nodeType===8||(e.nodeType===3&&!e.data.trim())||(e.nodeType===1&&shapes.has(e.localName))),'组中含语义标题、定义或其他特殊内容，未拆分。');
 const parent=n.parentElement,children=[...n.children],t=n.hasAttribute('transform');
 const mapped=t?children.map(c=>{check(!hidden(c),'变换组含隐藏子层，无法安全计算。');return mm(inv(parent.getScreenCTM()).multiply(mm(c.getScreenCTM())))}):[];
 const preservation=carryPlan(children,carry),old=current();if(t)children.forEach((c,i)=>setMatrix(c,mapped[i]));children.forEach((c,i)=>{for(const [k,v,style,priority] of preservation[i]){if(style)c.style.setProperty(k,v,priority);else c.setAttribute(k,v)}});n.replaceWith(...n.childNodes);commit(old,children.length===1?children[0]:null,'已解组，子对象保留原位置与组级继承属性。');if(children.length>1)globalThis.sketchObjectChooseMany?.(children);
}
function zmove(ns,op){
 ns=sortDom(atomic(ns));check(ns.length,'请先选择对象。');ns.forEach(guard);const p=ns[0].parentElement;
 check(ns.every(n=>n.parentElement===p&&!bound(n)),'层级操作需要同父组对象；绑定的标签和线条不单独调层。');
 const list=[...p.children].filter(n=>shape.has(n.localName)),sel=new Set(ns),old=current();
 if(op==='front'){for(const n of ns)p.append(n)}
 else if(op==='back'){const ref=list.find(n=>!sel.has(n));if(ref)for(const n of ns)p.insertBefore(n,ref)}
 else if(op==='up'){for(let i=list.length-2;i>=0;i--){if(sel.has(list[i])&&!sel.has(list[i+1])){list[i+1].after(list[i]);[list[i],list[i+1]]=[list[i+1],list[i]]}}}
 else{for(let i=1;i<list.length;i++){if(sel.has(list[i])&&!sel.has(list[i-1])){p.insertBefore(list[i],list[i-1]);[list[i],list[i-1]]=[list[i-1],list[i]]}}}
 snap(old);refresh();schedule();notify(old===current()?'已在该方向的最外层。':'已调整绘制顺序，可撤销。');
}
function transfer(n,target,where){
 check(!globalThis.sketch14CaptionGroupAt?.(n)&&!globalThis.sketch14CaptionGroupAt?.(target)&&(where!=='inside'||!globalThis.sketch14IsCaptionGroup?.(target)),'附着文字和形状不能拆开拖动，请拖它们外面的组。');
 guard(n);check(n!==target&&(!target||!n.contains(target)),'不能把组移入自己或其子层。');
 check(!bound(n),'绑定的标签和线条不能单独搬移。');
 const p=where==='root'?root:where==='inside'?target:target?.parentElement;
 check(p&&(p===root||p.localName==='g')&&(p===root||!p.closest('['+LOCK+'="1"],['+HIDDEN+'="1"]')),'只能移入未锁定的普通组或画布根。');
 const old=current(),ref=where==='before'?target:where==='after'?target.nextSibling:null;
 if(p!==n.parentElement){
  check(!attached(n)&&(!attached(p)||p===root),'带连接端点的对象不能改变层级归属。');
  let common=n.parentElement;while(common&&!common.contains(p))common=common.parentElement;
  plainGroupPath(p,common);plainGroupPath(n.parentElement,common);
  const m=mm(inv(p.getScreenCTM()).multiply(mm(n.getScreenCTM())));setMatrix(n,m);
 }
 p.insertBefore(n,ref);commit(old,n,'已调整图层，保留原来的画布位置。');
}


const sourceDialog=$('dialog'),code=$('code');
function locateSource(n){
 check(localTree(n),'请先选择要定位的图层。');const src=current();
 if(!sourceDialog.open)$('source').click();
 check(code.value===src,'源码已有未应用的修改，不覆盖你的编辑；请应用或取消后再定位。');
 const path=[];for(let el=n;el!==root;el=el.parentElement)path.push([...el.parentElement.children].indexOf(el));
 const copy=root.cloneNode(true);for(const el of copy.querySelectorAll('[data-sketch-select]'))el.removeAttribute('data-sketch-select');
 let t=copy;for(const i of path.reverse())t=t.children[i];check(t,'找不到所选源节点。');
 let serial=0,mark;do{mark='sketch-source-boundary-'+(++serial)}while(src.includes(mark));
 const start=document.createComment(mark+'s'),end=document.createComment(mark+'e');t.before(start);t.after(end);
 const open='<!--'+start.data+'-->',close='<!--'+end.data+'-->',marked=xml.serializeToString(copy);
 const at=marked.indexOf(open),last=marked.indexOf(close);
 check(at>=0&&last>=at&&marked.replace(open,'').replace(close,'')===src,'源码格式与当前画布不同，未误选其他同名元素。');
 code.focus();code.setSelectionRange(at,at);if(typeof code.setRangeText!=='function')return;
 // Collapse at the end first so browsers scroll a distant textarea selection into view, then select the exact subtree.
 code.setSelectionRange(last-open.length,last-open.length);code.setSelectionRange(at,last-open.length,'forward');
 if(code.scrollHeight>code.clientHeight){
  const line=src.slice(0,at).split('\n').length,style=getComputedStyle(code),height=parseFloat(style.lineHeight)||parseFloat(style.fontSize)*1.25;
  if(line>2)code.scrollTop=Math.max(0,(line-2)*height);
 }
 $('source-error').textContent='已定位「'+label(n)+'」的完整源码（'+(last-open.length-at)+' 个字符）。';
}
let autoSource=false;
$('source').addEventListener('click',()=>{if(selected&&!autoSource){const n=selected;queueMicrotask(()=>{if(sourceDialog.open&&code.value===current())warn(()=>locateSource(n))})}});
const locate=n=>{autoSource=true;try{locateSource(n)}finally{autoSource=false}};

const displayKeys=['data-sketch-display-src','data-sketch-display-prev'];
const ancestorHidden=n=>n.parentElement!==root&&hidden(n.parentElement);
function toggleFlag(n,k){
 check(localTree(n),'这个图层已不在画布上。');
 check(!n.parentElement.closest('['+LOCK+'="1"]'),'请先解锁父组。');
 const old=current();
 if(k==='lock'){
  if(n.getAttribute(LOCK)==='1')n.removeAttribute(LOCK);else n.setAttribute(LOCK,'1');
 }else{
  check(!locked(n),'请先解锁此图层及其子层。');check(!ancestorHidden(n),'请先显示父组。');
  const dl=n.style.display, da=n.getAttribute('display');
  if(n.getAttribute(HIDDEN)==='1'){
   const [source,prev]=displayKeys.map(k=>n.getAttribute(k));
   const safe=prev&&/^(inline|none|block|inherit|initial|unset|revert|contents|inline-block|table|list-item)$/i.test(prev)?prev:'';
   if(source==='style'){if(safe)n.style.setProperty('display',safe);else n.style.removeProperty('display')}
   else if(safe)n.setAttribute('display',safe);else n.removeAttribute('display');
   for(const k of [HIDDEN,...displayKeys])n.removeAttribute(k);
  }else if(dl==='none'||(!dl&&da==='none')){
   if(dl==='none')n.style.removeProperty('display');if(n.getAttribute('display')==='none')n.removeAttribute('display');
  }else{
   n.setAttribute(HIDDEN,'1');n.setAttribute(displayKeys[0],dl?'style':'attr');if(dl||da)n.setAttribute(displayKeys[1],dl||da);
   if(dl)n.style.setProperty('display','none');else n.setAttribute('display','none');
  }
  if(n.hasAttribute('style')&&!n.style.length)n.removeAttribute('style');
 }
 if(selected&&blocked(selected))sing(null);else globalThis.sketchLayoutSync?.();
 snap(old);refresh();schedule();notify(k==='lock'?(n.getAttribute(LOCK)==='1'?'已锁定；编辑前请解锁。':'已解锁图层。'):(hidden(n)?'已隐藏；导出也不显示此层。':'已显示图层。'));
}
function icon(b,k,on){
 const d=document.createElementNS(NS,'svg');d.setAttribute('width','14');d.setAttribute('height','14');d.setAttribute('viewBox','0 0 20 20');d.setAttribute('aria-hidden','true');
 const p=document.createElementNS(NS,'path');p.setAttribute('d',k==='lock'?(on?'M6 9V6a4 4 0 0 1 8 0v3M4.5 9h11v8h-11z':'M6 9V6a4 4 0 0 1 7.5-1.9M4.5 9h11v8h-11z'):(on?'M2 2l16 16M2 10S5 4 10 4c4 0 8 6 8 6s-4 6-8 6c-5 0-8-6-8-6z':'M2 10s3.5-6 8-6 8 6 8 6-3.5 6-8 6-8-6-8-6z M12.4 10a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0z'));
 p.setAttribute('stroke','currentColor');p.setAttribute('stroke-width','1.55');p.setAttribute('fill','none');p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');d.append(p);b.replaceChildren(d);
}
const mapping=new WeakMap();let dropping=null,lastDrop=null;
function stopDrag(){if(lastDrop){delete lastDrop.dataset.objDrop;lastDrop=null}dropping=null}
function dropWhere(b,n,e){const r=b.getBoundingClientRect(),frac=(e.clientY-r.top)/(r.height||1);return n.localName==='g'&&frac>=.28&&frac<=.72?'inside':frac<.5?'before':'after'}
globalThis.sketchObjectLayer=(b,n)=>{
 mapping.set(b,n);const aux=html('span','obj-tree-tools');if(hidden(n))b.classList.add('obj-layer-hidden');if(locked(n))b.classList.add('obj-layer-locked');
 if(globalThis.sketch14CaptionGroupAt?.(n))return aux; // lock/show/reorder frame and caption together, via their row
 for(const [k,active,other] of [['eye',hidden(n),ancestorHidden(n)||locked(n)],['lock',n.getAttribute(LOCK)==='1',!!n.parentElement.closest('['+LOCK+'="1"]')]]){
  const title=(k==='lock'?(active?'解锁 ':'锁定 '):(active?'显示 ':'隐藏 '))+label(n),h=btn(null,'',()=>warn(()=>toggleFlag(n,k)),title);h.dataset.objLayerAction=k;h.setAttribute('aria-pressed',String(active));h.disabled=other;icon(h,k,active);aux.append(h);
 }
 b.draggable=inMain(n)&&!blocked(n)&&!bound(n)&&!$('layer-search').value.trim();
 return aux;
};
tree.addEventListener('dragstart',e=>{const b=e.target.closest?.('button'),n=mapping.get(b);if(!b?.draggable||!n){e.preventDefault();return}dropping=n;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain','内部图层');});
tree.addEventListener('dragover',e=>{if(!dropping)return;const b=e.target.closest?.('button'),n=mapping.get(b);if(!n||n===dropping||dropping.contains(n))return;e.preventDefault();e.dataTransfer.dropEffect='move';if(lastDrop&&b!==lastDrop)delete lastDrop.dataset.objDrop;lastDrop=b;b.dataset.objDrop=dropWhere(b,n,e)});
tree.addEventListener('drop',e=>{if(!dropping)return;const b=e.target.closest?.('button'),n=mapping.get(b),src=dropping;stopDrag();if(!n)return;e.preventDefault();warn(()=>transfer(src,n,dropWhere(b,n,e)))});
document.addEventListener('dragend',stopDrag);
const toRoot=html('div','obj-drop-root');toRoot.textContent='拖动图层到这里：移到画布根层';toRoot.title='在图层上半／下半放开以调整顺序，拖到组中央可移入组。';tree.after(toRoot);
toRoot.addEventListener('dragover',e=>{if(dropping){e.preventDefault();e.dataTransfer.dropEffect='move';toRoot.classList.add('drag-over')}});
toRoot.addEventListener('dragleave',()=>toRoot.classList.remove('drag-over'));
toRoot.addEventListener('drop',e=>{e.preventDefault();toRoot.classList.remove('drag-over');const src=dropping;stopDrag();if(src)warn(()=>transfer(src,null,'root'))});
const tools=html('details','obj-tools');tools.id='object-tools';const title=html('summary');title.textContent='对象与图层';tools.append(title);
const grid=html('div','obj-commands');tools.append(grid);inspector.after(tools);
const actions={'copy':['复制','复制所选对象（Ctrl+C）',()=>{clip=planCopy(members());notify('已复制到画板剪贴板。')}],
 'paste':['粘贴','原位粘贴副本（Ctrl+V）',()=>pastePlan(clip)],'duplicate':['原位克隆','复制所选对象并原位粘贴（Ctrl+D）',()=>pastePlan(planCopy(members()))],
 'group':['编组','所选相邻对象编组（Ctrl+G）',()=>group(members())], 'ungroup':['解组','解除选中的组（Ctrl+Shift+G）',()=>ungroup(selected)],
 'up':['上移一层','上移一层',()=>zmove(members(),'up')],'down':['下移一层','下移一层',()=>zmove(members(),'down')],'front':['置顶','放到本组最前面',()=>zmove(members(),'front')],'back':['置底','放到本组最后面',()=>zmove(members(),'back')],
 'source':['定位源码','在源码中准确选中当前图层',()=>locate(selected)]};
for(const [k,[label,tip,fn]] of Object.entries(actions))grid.append(btn('obj-'+k,label,()=>warn(fn),tip));
globalThis.sketchObjectActions=Object.freeze({
  run(k){if(typeof k!=='string'||!Object.hasOwn(actions,k))return false;return warn(actions[k][2]);},
  hasPaste:()=>clip?.doc===root&&root.contains(clip.parent)
});
const help=html('small');help.textContent='Shift 点选可多选。图层列表中从上往下是从后往前的绘制顺序。';tools.append(help);
window.addEventListener('keydown',e=>{
 if(document.querySelector('dialog[open]')||e.defaultPrevented||e.isComposing||e.altKey||!((e.ctrlKey||e.metaKey))||e.target.closest?.('input,textarea,select,[contenteditable="true"]')||globalThis.getSelection?.()?.toString())return;
 const k=e.key.toLowerCase(),cmd=({c:'copy',d:'duplicate',v:'paste',g:e.shiftKey?'ungroup':'group'})[k];if(!cmd||(k==='v'?!clip:!members().length))return;
 e.preventDefault();e.stopImmediatePropagation();warn(actions[cmd][2]);
},true);
const ov=html('div','obj-overlay');ov.hidden=true;ov.setAttribute('aria-label','选中对象变换控制柄');document.body.append(ov);
const spec=[['nw',0,0],['ne',1,0],['sw',0,1],['se',1,1],['rotate',.5,0]], handles=new Map();
let gesture=null,rid=0;
const schedule=()=>{if(!rid)rid=requestAnimationFrame(paint)};
function paint(){
 rid=0;const n=selected,ns=members();if(!geomOK(n)||ns.length!==1||stage.dataset.layoutFrame==='true'||(stage.dataset.drawTool&&stage.dataset.drawTool!=='select')||document.querySelector('dialog[open]')){ov.hidden=true;return}
 try{
  const g=geo(n),b=g.b,sm=g.sm,r=stage.getBoundingClientRect();ov.hidden=false;
  Object.assign(ov.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
  for(const [k,x,y] of spec){
   const p=pt(sm,b.x+x*b.width,b.y+y*b.height),h=handles.get(k);
   if(k==='rotate'){
    let dx=sm.c,dy=sm.d,len=Math.hypot(dx,dy);if(!len){dx=0;dy=1;len=1}p.x-=dx/len*26;p.y-=dy/len*26;
   }
   h.hidden=k!=='rotate'&&(b.width<=1e-8||b.height<=1e-8);
   h.style.left=(p.x-r.left)+'px';h.style.top=(p.y-r.top)+'px';
  }
  // Numeric fields should track keyboard drags, linked operations and undo as well.
  if(!gesture){const vals={x:g.pos.x,y:g.pos.y,width:b.width*g.sx,height:b.height*g.sy,angle:g.angle,rx:n.rx?.baseVal?.value??0,opacity:Number(getComputedStyle(n).opacity)};
   for(const [k,v] of Object.entries(vals)){const i=document.getElementById('obj-'+k);if(i&&i!==document.activeElement)i.value=String(Number(v.toFixed(5)))}}
 }catch{ov.hidden=true}
}
function restoreDrag(d){for(const [k,v] of d.original){if(v===null)d.n.removeAttribute(k);else d.n.setAttribute(k,v)}globalThis.sketchSyncConnectors?.();schedule()}
function stopHandle(e,cancel){
 const d=gesture;if(!d||(e&&d.id!==e.pointerId))return;gesture=null;
 try{if(d.h.hasPointerCapture(d.id))d.h.releasePointerCapture(d.id)}catch{}
 if(root!==d.doc||!root.contains(d.n))return;
 if(cancel||selected!==d.n||blocked(d.n)){restoreDrag(d);notify('已取消对象变换。')}
 else if(d.changed){commit(d.before,undefined,d.key==='rotate'?'已旋转对象，可撤销。':'已调整尺寸，可撤销。')}
 schedule();
}
for(const [key,x,y] of spec){
 const h=btn('obj-handle-'+key,key==='rotate'?'⤾':'',null,key==='rotate'?'拖动旋转；Shift 每 15° 吸附':'拖动缩放；Shift 保持比例');
 h.type='button';h.className='obj-handle obj-'+key;h.tabIndex=-1;ov.append(h);handles.set(key,h);
 h.addEventListener('pointerdown',e=>{if(e.button!==0||gesture)return;e.preventDefault();e.stopImmediatePropagation();warn(()=>{
  const n=guard(selected),g=geo(n),z=g.b,q=pt(inv(n.parentElement.getScreenCTM()),e.clientX,e.clientY),center=pt(g.m,z.x+z.width/2,z.y+z.height/2);
  const orig=new Map(['transform','x','y','width','height','cx','cy','r','rx','ry'].map(k=>[k,n.getAttribute(k)]));
  const i=inv(g.sm),initial=pt(i,e.clientX,e.clientY);
  gesture={n,h,id:e.pointerId,doc:root,key,original:orig,before:current(),g,x,y,ip:i,pp:inv(n.parentElement.getScreenCTM()),start:initial,center,angle:Math.atan2(q.y-center.y,q.x-center.x),changed:false};
  try{h.setPointerCapture(e.pointerId)}catch{}
 })});
 h.addEventListener('pointermove',e=>{const d=gesture;if(!d||d.id!==e.pointerId||d.h!==h)return;
  e.preventDefault();e.stopImmediatePropagation();try{check(root===d.doc&&selected===d.n&&!blocked(d.n),'对象已改变。');
   const {g,n}=d,b=g.b;
   if(key==='rotate'){const q=pt(d.pp,e.clientX,e.clientY);let delta=(Math.atan2(q.y-d.center.y,q.x-d.center.x)-d.angle)*180/Math.PI;if(e.shiftKey)delta=Math.round((g.angle+delta)/15)*15-g.angle;rotate(n,g,delta)}
   else{const q=pt(d.ip,e.clientX,e.clientY),ax=b.x+(1-x)*b.width,ay=b.y+(1-y)*b.height;
    let sx=Math.max(.002,1+(q.x-d.start.x)/(b.width*(x?1:-1))),sy=Math.max(.002,1+(q.y-d.start.y)/(b.height*(y?1:-1)));
    if(e.shiftKey||n.localName==='circle'){const s=Math.abs(sx-1)>Math.abs(sy-1)?sx:sy;sx=sy=s}
    if(nativeBox(n))setBox(n,x?b.x:ax-b.width*sx,y?b.y:ay-b.height*sy,b.width*sx,b.height*sy);else setMatrix(n,scaleAbout(g.m,ax,ay,sx,sy));
   }
   d.changed=true;globalThis.sketchSyncConnectors?.();schedule();
  }catch{stopHandle(e,true)}});
 h.addEventListener('pointerup',e=>stopHandle(e,false));h.addEventListener('pointercancel',e=>stopHandle(e,true));h.addEventListener('lostpointercapture',e=>stopHandle(e,true));
}
window.addEventListener('keydown',e=>{if(gesture&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();stopHandle(null,true)}},true);
const watch=new MutationObserver(schedule);watch.observe(stage,{subtree:true,childList:true,attributes:true,characterData:true});
window.addEventListener('resize',schedule);window.addEventListener('sketch-viewport-change',schedule);window.addEventListener('scroll',schedule,true);
for(const d of document.querySelectorAll('dialog'))d.addEventListener('close',schedule);
if('ResizeObserver' in window)new ResizeObserver(schedule).observe(stage);
layers();if(selected)fields();schedule();
})();
