/* v1.5: one inspector for solid paints, canvas sampling, style transfer and static SVG gradients. */
;(()=>{
'use strict';
const panel=$('fields'), stage=$('stage'), pal=panel?.closest('.inspector')?.querySelector('#art-palette');
if(!pal||!stage)return;
const ui=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n};
const make=(tag,attrs={})=>{const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n};
const button=(id,label,fn)=>{const b=ui('button',label);b.type='button';if(id)b.id=id;b.onclick=fn;return b};
const field=(txt,c)=>{const l=ui('label',txt);l.append(c);return l};
const input=(type,id)=>{const n=ui('input');n.type=type;if(id)n.id=id;return n};
const option=(select,value,name)=>{const n=ui('option',name);n.value=value;select.append(n)};
const query=id=>pal.querySelector('#'+id);
const channel=query('art-paint'),bank=query('art-palette-kind'),native=query('art-color'),swatches=query('art-swatches'),hint=query('art-color-help');
const kinds='rect,circle,ellipse,path,line,polyline,polygon,text,tspan,use';
const definitions='defs,clipPath,mask,marker,pattern,symbol,filter';
const editable=n=>!!(n?.namespaceURI===NS&&root?.contains(n)&&n.matches(kinds)&&!n.closest(definitions)&&!globalThis.sketchObjectPickBlocked?.(n)&&!globalThis.sketchIsConnector?.(n)&&!n.hasAttribute('data-sketch-link-label'));
const attr=(n,k,v)=>{n.style.removeProperty(k);if(!n.style.length)n.removeAttribute('style');n.setAttribute(k,v)};
const channelOk=(n,k)=>editable(n)&&!(k==='fill'&&n.localName==='line');
const colors={basic:[['#2563eb','蓝'],['#7c3aed','紫'],['#059669','绿'],['#ea580c','橙'],['#dc2626','红'],['#111827','黑'],['#ffffff','白']],okabe:['#0072b2','#e69f00','#56b4e9','#009e73','#f0e442','#d55e00','#cc79a7','#000000'],muted:['#496a81','#67856c','#9a6b5c','#877b9e','#a48a53','#5e8788'],mono:['#222222','#515151','#808080','#ababab','#d5d5d5','#f2f2f2']};
const compact=ui('div',null,'p15-paint-rows');compact.append(channel.parentElement,bank.parentElement,native.parentElement);
pal.querySelector('legend').textContent='颜色与样式';pal.classList.add('p15-paint');pal.insertBefore(compact,swatches);
const base=ui('option','基础色');base.value='basic';bank.prepend(base);bank.value='basic';
native.setAttribute('aria-label','自选色');channel.setAttribute('aria-label','颜色应用到');bank.setAttribute('aria-label','颜色预设');
const helpText=m=>{hint.textContent=m;notify(m)};
const tools=ui('div',null,'p15-paint-tools');pal.insertBefore(tools,hint);
const noPaint=button('p15-no-paint','无色',()=>assign(selected,channel.value,'none'));
const eyedrop=button('p15-eyedrop','吸管',()=>begin('sample'));eyedrop.title='从画布中的合成像素取色（含图片和渐变）';
const brush=button('p15-brush','样式刷',()=>begin('brush'));brush.title='将此对象的填充、描边、线宽刷给另一对象；文字之间也会复制字号';
const grad=button('p15-gradient','渐变…',()=>openGradient());tools.append(noPaint,eyedrop,brush,grad);
const roleName=()=>channel.value==='stroke'?'描边':'填充';
const beforeFields=globalThis.sketchAppearanceFields;
globalThis.sketchAppearanceFields=(n,p)=>{beforeFields?.(n,p);if(pal.nextElementSibling!==panel||pal.parentElement!==panel.parentElement)panel.before(pal);p.querySelector('.ap14-paints')?.remove();p.querySelector('.ap14-palette-wrap')?.remove()};
panel.before(pal);
let mode=null,job=null,clickFence=null;
function assign(n,k,v){if(!channelOk(n,k))return;const old=current();attr(n,k,v);snap(old);refresh();notify('已修改'+(k==='stroke'?'描边':'填充')+'，可撤销。')}
const ramp=id=>root?.querySelector('#'+CSS.escape(id));
function localPaint(v){
 const m=/^url\(\s*(["']?)(.*?)\1\s*\)(?:\s+.*)?$/i.exec(v||'');if(!m)return null;
 let p=m[2];if(!p.startsWith('#')){try{const u=new URL(p,document.baseURI),here=new URL(document.baseURI);p=u.hash;u.hash='';here.hash='';if(u.href!==here.href)return null}catch{return null}}
 try{p=decodeURIComponent(p.slice(1))}catch{return null}return p&&/^[\w.:\-\u0080-\uffff]+$/u.test(p)&&ramp(p)?p:null;
}
function objectPaint(n,k){
 const cs=getComputedStyle(n).getPropertyValue(k).trim();
 if(!cs.includes('url('))return cs;
 const id=localPaint(cs)||localPaint(n.style.getPropertyValue(k)||n.getAttribute(k));return id?'url(#'+id+')':null;
}
const cv=document.createElement('canvas');cv.width=cv.height=1;const ctx=cv.getContext('2d',{willReadFrequently:true});
const hex=a=>'#'+Array.from(a).slice(0,3).map(v=>v.toString(16).padStart(2,'0')).join('');
function rgba(s){
 if(!s||!CSS.supports('color',s)||s==='currentColor')return null;
 ctx.clearRect(0,0,1,1);ctx.fillStyle=s;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data];
}
function drawSwatches(){
 swatches.replaceChildren();
 for(const item of colors[bank.value]||colors.basic){const [c,name]=Array.isArray(item)?item:[item,null],b=button(null,'',()=>assign(selected,channel.value,c));
  b.style.backgroundColor=c;b.title=name?name+' '+c:c;b.setAttribute('aria-label',name?'设为'+name+'色'+roleName():'应用颜色 '+c);swatches.append(b)}
}
function sync(rebuild=false){
 if(mode&&(selected!==mode.source||root!==mode.doc||!editable(selected)))endMode();
 const n=selected,good=editable(n);if(n?.localName==='line'&&channel.value==='fill'){channel.value='stroke';rebuild=true}
 if(rebuild)drawSwatches();
 const ok=channelOk(n,channel.value);channel.disabled=bank.disabled=!good;
 native.disabled=grad.disabled=eyedrop.disabled=noPaint.disabled=!ok;brush.disabled=!good;
 swatches.querySelectorAll('button').forEach(b=>b.disabled=!ok);
 const val=ok?objectPaint(n,channel.value):'',solid=rgba(val);
 native.value=solid?hex(solid):'#000000';
 hint.textContent=mode?mode.message:(!good?'先选一个未锁定的图形。':roleName()+'：'+(val?.startsWith('url(')?'渐变或图案':val==='none'?'无色':solid?hex(solid):'未设置'));
 eyedrop.setAttribute('aria-pressed',String(mode?.type==='sample'));brush.setAttribute('aria-pressed',String(mode?.type==='brush'));
}
channel.onchange=()=>{endMode();sync(true)};bank.onchange=()=>sync(true);native.onchange=()=>assign(selected,channel.value,native.value);
new MutationObserver(()=>sync()).observe($('selected'),{childList:true}); // after legacy palette's state updater
function endMode(){mode=null;stage.classList.remove('p15-armed')}
function begin(type){
 if(mode?.type===type){endMode();sync();return}if(!editable(selected))return;
 const message=type==='sample'?'点击画布上的颜色；Esc 取消。':'点击要套用样式的图形；Esc 取消。';
 mode={type,doc:root,source:selected,k:channel.value,message};stage.classList.add('p15-armed');sync();notify(message);
}
function transferable(n,target){
 const ss=getComputedStyle(n),bag={};for(const k of ['fill','stroke']){const v=objectPaint(n,k);if(v&&channelOk(target,k))bag[k]=v}
 for(const k of ['fill-opacity','stroke-opacity','stroke-width'])bag[k]=ss.getPropertyValue(k);
 if(n.matches('text,tspan')&&target.matches('text,tspan'))bag['font-size']=ss.fontSize;
 return bag;
}
// Render the same static drawing (no selection or guides) in a tiny clipped SVG viewport.
// Retain the full nested viewport for percentage geometry; do not allocate a figure-sized canvas.
async function pixel(doc,x,y){
 const rect=doc.getBoundingClientRect();if(x<rect.left||x>=rect.right||y<rect.top||y>=rect.bottom)throw Error('请在图稿范围内取色。');
 const c=doc.cloneNode(true);for(const n of [c,...c.querySelectorAll('[data-sketch-select]')])n.removeAttribute('data-sketch-select');
 const outer=make('svg',{width:3,height:3,viewBox:[(x-rect.left)-1.5,(y-rect.top)-1.5,3,3].join(' ')});
 c.setAttribute('x','0');c.setAttribute('y','0');c.setAttribute('width',rect.width);c.setAttribute('height',rect.height);c.style.removeProperty('width');c.style.removeProperty('height');outer.append(c);
 const img=new Image(),url=URL.createObjectURL(new Blob([xml.serializeToString(outer)],{type:'image/svg+xml'}));
 try{img.src=url;await img.decode();const surface=document.createElement('canvas');surface.width=surface.height=3;const g=surface.getContext('2d',{willReadFrequently:true});
  g.drawImage(img,0,0);const a=g.getImageData(1,1,1,1).data;return a[3]===255?hex(a):a[3]===0?'none':'rgba('+[a[0],a[1],a[2],+(a[3]/255).toFixed(4)].join(',')+')';
 }finally{URL.revokeObjectURL(url)}
}
const halt=e=>{e.preventDefault();e.stopImmediatePropagation()};
window.addEventListener('pointerdown',async e=>{
 const m=mode;if(!m||!stage.contains(e.target)||e.button!==0||e.isPrimary===false)return;
 if(document.querySelector('dialog[open]')){endMode();sync();return}halt(e);clickFence={at:performance.now(),target:e.target};
 if(!editable(m.source)||root!==m.doc||selected!==m.source){endMode();sync();return}
 if(m.type==='brush'){
  const target=e.target.closest?.(kinds);if(!editable(target)||target===m.source){helpText('请选择另一个未锁定的普通图形。Esc 取消。');return}
  const old=current(),bag=transferable(m.source,target);for(const [k,v] of Object.entries(bag))attr(target,k,v);
  endMode();snap(old);select(target);notify('已复制样式，保留目标几何与文字内容；可撤销。');return;
 }
 if(m.busy)return;m.busy=true;
 try{const v=await pixel(m.doc,e.clientX,e.clientY);
  if(mode!==m||root!==m.doc||selected!==m.source||!channelOk(m.source,m.k))return;
  endMode();assign(m.source,m.k,v);notify('已取画布像素颜色：'+v+'。可撤销。');
 }catch{if(mode===m){m.busy=false;helpText('该位置无法取色。请点图稿内，或按 Esc 退出。')}}
},true);
window.addEventListener('click',e=>{if(clickFence&&performance.now()-clickFence.at<1400&&clickFence.target===e.target){clickFence=null;halt(e)}},true);
window.addEventListener('keydown',e=>{if(mode&&e.key==='Escape'){halt(e);endMode();sync();notify('已取消取样，图稿未改。')}},true);
window.addEventListener('blur',()=>{if(mode){endMode();sync()}});

// Gradient edits are staged until Apply. Flatten inherited gradient attributes/stops into
// a new local definition, never change a shared imported paint server in place.
const gdlg=ui('dialog');gdlg.id='p15-grad-dialog';gdlg.setAttribute('aria-labelledby','p15-grad-title');
const title=ui('h2','编辑渐变');title.id='p15-grad-title';const sub=ui('p','修改只用于当前对象。原图中其他对象即使共用这个渐变，也不会改变。','p15-sub');
const kind=ui('select');kind.id='p15-grad-kind';option(kind,'linearGradient','线性');option(kind,'radialGradient','径向');
const gp=ui('div',null,'p15-ramp');gp.setAttribute('role','img');gp.setAttribute('aria-label','色阶预览');
const list=ui('div');list.id='p15-stop-list';const add=button('p15-stop-add','＋ 添加色标',addStop);
const axes=ui('details',null,'p15-axes');axes.append(ui('summary','方向与坐标'));const coordBox=ui('div',null,'p15-coords');axes.append(coordBox);
const warn=ui('p',null,'p15-error');warn.id='p15-grad-error';warn.setAttribute('aria-live','polite');
const foot=ui('footer');const apply=button('p15-grad-apply','应用到对象',finishGradient);apply.className='primary';
foot.append(button('p15-grad-cancel','取消',()=>gdlg.close()),apply);
gdlg.append(title,sub,field('类型',kind),gp,ui('small','色阶预览；方向和坐标按目标形状计算。'),list,add,axes,warn,foot);document.body.append(gdlg);
const coordNames={linearGradient:['x1','y1','x2','y2'],radialGradient:['cx','cy','r','fx','fy','fr']};
const labels={x1:'起点 X',y1:'起点 Y',x2:'终点 X',y2:'终点 Y',cx:'圆心 X',cy:'圆心 Y',r:'半径',fx:'焦点 X',fy:'焦点 Y',fr:'焦点半径'};
const defaults={x1:'0%',y1:'0%',x2:'100%',y2:'0%',cx:'50%',cy:'50%',r:'50%',fx:'',fy:'',fr:'0%'};
const xlink='http://www.w3.org/1999/xlink';
const refOf=g=>g.getAttribute('href')||g.getAttributeNS(xlink,'href')||'';
const localTag=n=>n&&['linearGradient','radialGradient'].includes(n.localName);
function gradientChain(g){
 const out=[],seen=new Set();
 for(let item=g;item;){
  if(seen.has(item)||out.length>=32||!localTag(item))throw Error('这个渐变存在循环或不支持的引用；未改动原图。');
  out.push(item);seen.add(item);const h=refOf(item);
  if(!h)break;if(!/^#[\w.:\-\u0080-\uffff]+$/u.test(h)||!(item=ramp(h.slice(1))))throw Error('渐变引用不存在；未改动原图。');
 }
 return out;
}
function stopOffset(n){const v=n.getAttribute('offset')||'0';const p=Number.parseFloat(v);return Number.isFinite(p)?Math.max(0,Math.min(100,p*(v.trim().endsWith('%')?1:100))):0}
function readStop(n){
 const cs=getComputedStyle(n),s=rgba(cs.stopColor),raw=cs.stopOpacity;
 if(!s)throw Error('色标颜色无法解析，未改动原渐变。');
 const a=raw.endsWith('%')?parseFloat(raw)/100:Number(raw);return {at:stopOffset(n),color:hex(s),alpha:+(a*s[3]/255).toFixed(6),original:n,changes:{}};
}
function coordsFor(gtype,chain){
 const attrs={},common={};
 for(const k of ['gradientUnits','gradientTransform','spreadMethod','color-interpolation']){const hit=chain.find(x=>x.hasAttribute(k));if(hit)common[k]=hit.getAttribute(k)}
 for(const k of coordNames[gtype]){const el=chain.find(x=>x.localName===gtype&&x.hasAttribute(k));if(el)attrs[k]=el.getAttribute(k)}
 return {attrs,common};
}
function model(n,role){
 const val=objectPaint(n,role),id=localPaint(val),g=id?ramp(id):null,existing=localTag(g),chain=existing?gradientChain(g):[];
 if(g&&!existing)throw Error('该属性是图案，不是渐变；如要替换，请先明确选一个纯色。');
 const kind=existing?g.localName:'linearGradient',coords=coordsFor(kind,chain),layer=chain.find(x=>[...x.children].some(c=>c.localName==='stop'));
 const rawStops=layer?[...layer.children].filter(s=>s.localName==='stop'):[];
 if(rawStops.length>48)throw Error('此渐变有超过 48 个色标；保留原图，不会截断。');
 const stops=rawStops.length?rawStops.map(readStop):[{at:0,color:hex(rgba(val)||[39,127,152]),alpha:1,changes:{}},{at:100,color:'#ffffff',alpha:1,changes:{}}];
 // SVG's effective offsets never run backward, even in imported documents.
 let previous=0;for(const s of stops)previous=s.at=Math.max(previous,s.at);
 return {n,role,doc:root,id:existing?id:null,from:kind,kind,g,original:g?.outerHTML,sourcePaint:val,sourceChain:chain.map(el=>[el,el.outerHTML]),stops,coords:coords.attrs,common:coords.common,dirty:false};
}
function openGradient(){
 if(gdlg.open||!channelOk(selected,channel.value))return;
 endMode();sync();try{job=model(selected,channel.value)}catch(e){helpText(e.message);return}
 kind.value=job.kind;axes.open=false;warn.textContent='';title.textContent=(job.id?'编辑':'创建')+roleName()+'渐变';showStops();showCoords();gdlg.showModal();
}
gdlg.addEventListener('close',()=>{job=null;list.replaceChildren();coordBox.replaceChildren()});
function updateRamp(){if(!job)return;
 const arr=job.stops.map(s=>{const c=parseInt(s.color.slice(1),16);return 'rgba('+[(c>>16)&255,(c>>8)&255,c&255,s.alpha].join(',')+') '+s.at+'%'});
 if(arr.length===1)arr.push(arr[0]);gp.style.setProperty('--ramp','linear-gradient(90deg,'+arr.join(',')+')');
}
function showStops(){
 list.replaceChildren();job.stops.forEach((s,i)=>{
  const row=ui('div',null,'p15-stop'),at=input('number'),color=input('color'),alpha=input('number'),del=button(null,'删除',()=>{
   if(job.stops.length<=1)return;job.stops.splice(i,1);job.dirty=true;showStops()});
  at.min=alpha.min='0';at.max=alpha.max='100';at.step=alpha.step='any';at.value=String(+s.at.toFixed(6));color.value=s.color;alpha.value=String(+(s.alpha*100).toFixed(6));
  [at,color,alpha].forEach((w,i)=>w.className=['p15-offset','p15-color','p15-alpha'][i]);
  at.setAttribute('aria-label','色标 '+(i+1)+' 位置百分比');alpha.setAttribute('aria-label','色标 '+(i+1)+' 不透明度百分比');color.setAttribute('aria-label','色标 '+(i+1)+' 颜色');del.setAttribute('aria-label','删除色标 '+(i+1));
  at.oninput=()=>{s.at=at.value===''?NaN:Number(at.value);s.changes.at=true;job.dirty=true;updateRamp()};color.oninput=color.onchange=()=>{s.color=color.value;s.changes.color=true;job.dirty=true;updateRamp()};
  alpha.oninput=()=>{s.alpha=alpha.value===''?NaN:Number(alpha.value)/100;s.changes.alpha=true;job.dirty=true;updateRamp()};
  del.disabled=job.stops.length<=1;row.append(field('位置 %',at),field('颜色',color),field('不透明 %',alpha),del);list.append(row);
 });add.disabled=job.stops.length>=48;updateRamp();
}
function addStop(){
 if(!job||job.stops.length>=48)return;
 if(job.stops.some(s=>!Number.isFinite(s.at)||s.at<0||s.at>100)){warn.textContent='请先把已有色标位置设为 0–100。';return}
 let max=-1,where=0;for(let j=0;j<=job.stops.length;j++){const left=j?job.stops[j-1].at:0,right=j<job.stops.length?job.stops[j].at:100;if(right-left>max){max=right-left;where=j}}
 const left=job.stops[Math.max(0,where-1)],right=job.stops[Math.min(where,job.stops.length-1)],start=where?left.at:0,end=where<job.stops.length?right.at:100;
 const mix=[1,3,5].map(i=>Math.round((parseInt(left.color.slice(i,i+2),16)+parseInt(right.color.slice(i,i+2),16))/2));job.stops.splice(where,0,{at:(start+end)/2,color:hex(mix),alpha:(left.alpha+right.alpha)/2,changes:{}});job.dirty=true;showStops();warn.textContent='';
}
function showCoords(){coordBox.replaceChildren();for(const k of coordNames[job.kind]){const n=input('text','p15-axis-'+k);n.maxLength=56;n.placeholder=defaults[k]||'随圆心';n.value=job.coords[k]||'';n.oninput=()=>{job.dirty=true;job.coords[k]=n.value.trim()};coordBox.append(field(labels[k],n))}}
kind.onchange=()=>{if(!job||kind.value===job.kind)return;job.kind=kind.value;job.coords=job.kind===job.from&&job.g?coordsFor(job.kind,gradientChain(job.g)).attrs:{};job.dirty=true;showCoords()};
const validCoord=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?(?:%|px|pt|pc|cm|mm|in|em|ex)?$/i;
function uniqueId(){let i=1;while(ramp('sketch-paint-'+i))i++;return 'sketch-paint-'+i}
function gradNode(j,id){
 const g=make(j.kind,{id,'data-sketch-paint':'1',...j.common});
 for(const [k,v] of Object.entries(j.coords)){if(!v)continue;if(!validCoord.test(v)||!Number.isFinite(parseFloat(v))||(k==='r'||k==='fr')&&parseFloat(v)<0)throw Error('请检查渐变坐标：'+labels[k]);g.setAttribute(k,v)}
 let prev=0;
 for(const s of j.stops){if(!Number.isFinite(s.at)||s.at<prev||s.at>100||!Number.isFinite(s.alpha)||s.alpha<0||s.alpha>1)throw Error('位置须按顺序从 0 到 100；不透明度须在 0–100% 内。');prev=s.at;
  // Presentation is computed in the original context (inherited stop-color/currentColor included).
  // Preserve explicit original solid/opacity values when safe, otherwise use the resolved appearance.
  const stop=make('stop',{offset:+s.at.toFixed(6)+'%','stop-color':s.color,'stop-opacity':String(+s.alpha.toFixed(6))});
  g.append(stop);
 }
 return g;
}
function inUse(id,n){
 const exact=new RegExp('url\\(\\s*["\\x27]?\\s*#'+id+'\\s*["\\x27]?\\s*\\)','i'); // generated IDs only
 for(const x of [root,...root.querySelectorAll('*')]){
  if(x===n||n.contains(x))continue;
  for(const a of x.attributes)if((a.localName==='href'&&a.value.trim()==='#'+id)||exact.test(a.value))return true;
 }
 return false;
}
function finishGradient(){
 const j=job;if(!j)return;
 if(root!==j.doc||selected!==j.n||!channelOk(j.n,j.role)||objectPaint(j.n,j.role)!==j.sourcePaint||j.sourceChain.some(([el,markup])=>!root.contains(el)||el.outerHTML!==markup)){warn.textContent='对象或原渐变已改变，请重新打开；本次未写入。';return}
 if(j.id&&!j.dirty){gdlg.close();return}
 try{
  const id=uniqueId(),g=gradNode(j,id),before=current();
  const lim=typeof svgLimit==='number'?svgLimit:4*1024*1024;
  const gradMarkup=xml.serializeToString(g),upper=before.length+gradMarkup.length+160;
  if(upper>lim||(upper>lim/3&&new Blob([before,gradMarkup]).size+160>lim))throw Error('渐变会超出图稿大小上限。');
  if(typeof svgNodeLimit==='number'&&root.getElementsByTagName('*').length+g.childElementCount+3>svgNodeLimit)throw Error('渐变会超出图元上限。');
  let defs=[...root.children].find(n=>n.namespaceURI===NS&&n.localName==='defs');if(!defs){defs=make('defs');root.prepend(defs)}
  defs.append(g);attr(j.n,j.role,'url(#'+id+')');
  if(j.g?.getAttribute('data-sketch-paint')==='1'&&/^sketch-paint-\d+$/.test(j.id||'')&&!inUse(j.id,j.g))j.g.remove();
  gdlg.close();snap(before);refresh();notify('已应用渐变，只改当前对象，可一步撤销。');
 }catch(e){warn.textContent=e.message}
}
sync(true);if(selected)fields();
})();
