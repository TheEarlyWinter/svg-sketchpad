/* The everyday workflow: discoverable starts, drill groups, local object actions
 * and attached text. Overlays and focus state never enter the exported drawing. */
;(()=>{
'use strict';
const stage=$('stage'), nav=document.querySelector('header>nav'), cap=document.querySelector('#board>.caption');
if(!stage||!nav||!cap)return;
const E=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n};
const B=(id,txt,fn,title)=>{const n=E('button',txt);n.type='button';if(id)n.id=id;if(title)n.title=title;if(fn)n.onclick=fn;return n};
const svg=tag=>document.createElementNS(NS,tag);
const constrain=(v,a,b)=>Math.max(a,Math.min(v,b));
const finite=(...v)=>v.every(n=>Number.isFinite(n)&&Math.abs(n)<1e12);
const fmt=v=>String(Math.abs(v)<1e-8?0:Number(v.toPrecision(11)));
const eat=e=>{e.preventDefault();e.stopImmediatePropagation()};
const isInput=n=>!!n?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])');
const modal=()=>Boolean(document.querySelector('dialog[open]'));
const exempt='defs,clipPath,mask,marker,symbol,pattern,filter';
const shapeHit='g,path,rect,circle,ellipse,line,polyline,polygon,text,tspan,use,image';
const nativeGroup='data-sketch-editor-group',groupMark='data-sketch-caption-group',textMark='data-sketch-caption';
const frames=new Set(['rect','ellipse','circle']);
const valid=n=>!!(n&&n!==root&&root?.contains(n)&&n.namespaceURI===NS&&!n.closest(exempt));
const blocked=n=>!!globalThis.sketchObjectPickBlocked?.(n);
function pair(g){
  if(g?.localName!=='g'||g.getAttribute(groupMark)!=='1'||g.children.length!==2)return null;
  const [frame,text]=g.children;
  if(!frames.has(frame.localName)||text.localName!=='text'||text.getAttribute(textMark)!=='1')return null;
  return {g,frame,text};
}
function pairAt(n){
  if(n?.localName==='tspan')n=n.closest('text');
  return n?pair(n.parentElement):null;
}
const pairNear=n=>pair(n)||pairAt(n);
const isCaptionText=n=>{const p=pairAt(n);return !!p&&(p.text===n||p.text.contains(n))};
globalThis.sketch14CaptionText=isCaptionText;
globalThis.sketch14IsCaptionGroup=n=>!!pair(n);
globalThis.sketch14CaptionGroupAt=n=>pairAt(n)?.g||null;
globalThis.sketch14Atomic=n=>pairAt(n)?.g||n;
globalThis.sketch14DeleteTarget=n=>{const p=pairAt(n);return p?(isCaptionText(n)?p.text:p.g):n};
globalThis.sketch14AfterDelete=(n,p)=>{
  if(n?.getAttribute(textMark)==='1'&&p?.getAttribute(groupMark)==='1'&&!pair(p)){
    p.removeAttribute(groupMark);
    if(p.getAttribute('data-sketch-label-default')==='带标签图形')p.removeAttribute('data-sketch-label-default');
  }
};
globalThis.sketch14CanDelete=n=>{
  const keys=new Set([n,...n.querySelectorAll('[data-sketch-node]')].map(p=>p.getAttribute('data-sketch-node')).filter(Boolean));
  const labels=[...root.querySelectorAll('[data-sketch-link-label]')];
  for(const e of root.querySelectorAll('[data-sketch-connector="1"]')){
    if(!n.contains(e)&&!keys.has(e.getAttribute('data-sketch-from'))&&!keys.has(e.getAttribute('data-sketch-to')))continue;
    if(globalThis.sketchObjectIsLocked?.(e)||(e.id&&labels.some(t=>t.getAttribute('data-sketch-link-label')===e.id&&globalThis.sketchObjectIsLocked?.(t)))){
      notify('这会连带删除已锁定的连线或线上文字。请先解锁。');return false;
    }
  }
  return true;
};
const frameCenter=n=>{const b=n.getBBox(),x=b.x+b.width/2,y=b.y+b.height/2;
  if(!finite(x,y,b.width,b.height)||b.width<=0||b.height<=0)throw Error('当前图形没有可用的尺寸。');
  return {x,y,h:b.height};
};
const attr=(n,k,v)=>{if(v===null){if(n.hasAttribute(k))n.removeAttribute(k)}else if(n.getAttribute(k)!==String(v))n.setAttribute(k,String(v))};
function alignPair(p){
  const b=frameCenter(p.frame),base=p.g.getScreenCTM(),target=p.frame.getScreenCTM();
  if(!base||!target)return;
  const m=base.inverse().multiply(target),values=[m.a,m.b,m.c,m.d,m.e,m.f].map(Number);
  if(!finite(...values))return;
  const ox=p.text.getAttribute('x'),oy=p.text.getAttribute('y'),x=fmt(b.x),y=fmt(b.y);
  if(ox!==x||oy!==y){
    const appearance=globalThis.sketchAppearanceText;
    if(!appearance?.reposition?.(p.text,Number(x),Number(y))){
      // An ordinary multi-line label created by the earlier editor uses tspans
      // with explicit shared x; keep line spacing/style as the frame moves.
      const oldX=Number(ox),oldY=Number(oy);
      for(const t of p.text.querySelectorAll('tspan')){
        const tx=t.getAttribute('x'),ty=t.getAttribute('y');
        if(tx!==null&&/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(tx)&&finite(oldX,Number(tx)))attr(t,'x',fmt(Number(tx)+b.x-oldX));
        if(ty!==null&&/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(ty)&&finite(oldY,Number(ty)))attr(t,'y',fmt(Number(ty)+b.y-oldY));
      }
    }
    attr(p.text,'x',x);attr(p.text,'y',y);
  }
  const v=values.map(fmt);attr(p.text,'transform',v.join(' ')==='1 0 0 1 0 0'?null:'matrix('+v.join(' ')+')');
}
function syncCaptions(r,affected){
  if(!r?.isConnected||r.localName!=='svg'||r.namespaceURI!==NS)return;
  for(const g of (affected??r.querySelectorAll('g['+groupMark+'="1"]'))){
    if(!g||!r.contains(g)||g.closest(exempt)||g.namespaceURI!==NS)continue;
    const p=pair(g);if(!p||getComputedStyle(p.frame).display==='none')continue;
    try{alignPair(p)}catch{/* Keep the last usable anchor for temporarily hidden or singular transforms. */}
  }
}
globalThis.sketchSyncCaptionsOn=syncCaptions;
// Chain the existing per-gesture path. Update now, before undo/draft serialization
// or connector endpoints are measured, rather than racing a MutationObserver.
const syncLinks=globalThis.sketchSyncConnectors;
globalThis.sketchSyncConnectors=()=>{syncCaptions(root);return syncLinks?.()};

const groupTools=E('div',null,'b14-edit-nav');
groupTools.setAttribute('role','group');groupTools.setAttribute('aria-label','分组选择');
const storeKey='sketch14.';
const stored=k=>{try{return localStorage.getItem(storeKey+k)==='1'}catch{return false}};
const savePref=(k,v)=>{try{localStorage.setItem(storeKey+k,v?'1':'0')}catch{}};
let whole=stored('allGroups'),scope=null,seenDoc=root,menuSubject=null;
const allGroups=B('b14-group-mode','整组选取',()=>{whole=!whole;savePref('allGroups',whole);syncUI();
  notify(whole?'导入的组也会整组选中；双击进入，Alt 可临时选里面的对象。':'恢复精细选择：导入图直接选子项，新编组仍可整组选中。');
},'让导入 SVG 的组也单击整组；双击进组、Alt 临时选子项');
const enter=B('b14-enter','进入选中组',()=>{if(regular(selected)){scope=selected;select(null);syncUI();notify('已进入组内。点选子项；按 Esc 或点击“退出组内”可返回。');stage.focus({preventScroll:true})}});
const exit=B('b14-exit','退出组内',leave,'退出当前组（Esc）');
const crumb=E('span',null,'b14-crumb');crumb.id='b14-crumb';crumb.setAttribute('aria-live','polite');
groupTools.append(allGroups,enter,exit,crumb);
const view=document.getElementById('viewport-tools');if(view)view.append(groupTools);else cap.append(groupTools);
const regular=n=>valid(n)&&n.localName==='g'&&!pair(n)&&!blocked(n);
function leave(){
  if(!scope)return;
  const was=scope;scope=was.parentElement!==root&&regular(was.parentElement)?was.parentElement:null;
  select(valid(was)&&!blocked(was)?was:null);syncUI();stage.focus({preventScroll:true});
}
function topScope(n){return scope&&scope.contains(n)&&regular(scope)?scope:root}
function pick(n,e,updateScope=true){
  if(!valid(n))return n;
  if(scope&&topScope(n)===root&&updateScope){scope=null;syncUI()}
  if(n.localName==='tspan'&&!e?.altKey)n=n.closest('text')||n;
  if(e?.altKey)return n;
  const limit=topScope(n);
  let candidate=n;
  for(let p=n;p&&p!==limit&&p!==root;p=p.parentElement){
    if(p.localName==='g'&&(whole||p.hasAttribute(nativeGroup)||pair(p)))candidate=p;
  }
  if(candidate===n&&!e?.shiftKey&&selected!==scope&&regular(selected)&&selected.contains(n)&&limit.contains(selected))candidate=selected;
  return candidate;
}
globalThis.sketch14Pick=pick;

function openExisting(n){
  if(!valid(n)||blocked(n))return;
  if(globalThis.sketchAppearanceText?.edit)globalThis.sketchAppearanceText.edit(n);
  else globalThis.sketchViewportEditText?.(n,n);
}
const ld=E('dialog',null,'b14-label-dialog');ld.id='b14-label-dialog';ld.setAttribute('aria-labelledby','b14-label-heading');
const lf=E('form'), lh=E('h2','给形状加标签'), lhText=E('p','这段文字会随形状移动、缩放和旋转。');lh.id='b14-label-heading';
const ll=E('label','标签文字'),lval=E('textarea'), lerr=E('p',null,'b14-label-error');lval.id='b14-label-value';lval.rows=3;lval.maxLength=500;lval.placeholder='例如：光照处理';lerr.id='b14-label-error';lerr.setAttribute('role','alert');ll.append(lval);
const lfoot=E('div',null,'b14-actions'),lCancel=B('b14-label-cancel','取消',()=>ld.close()),lSave=B('b14-label-save','加到图上');lSave.className='primary';lSave.type='submit';
lfoot.append(lCancel,lSave);lf.append(lh,lhText,ll,lerr,lfoot);ld.append(lf);document.body.append(ld);
let pending=null;
ld.addEventListener('close',()=>{pending=null;stage.focus({preventScroll:true})});
function labelFor(n){
  const p=pairNear(n);if(p){openExisting(p.text);return}
  if(!valid(n)||blocked(n)||!frames.has(n.localName)||modal())return;
  try{frameCenter(n)}catch(ex){notify(ex.message);return}
  pending={doc:root,n};lval.value='';lerr.textContent='';ld.showModal();lval.focus();
}
function contrast(n){
  const m=getComputedStyle(n).fill.match(/^rgba?\(\s*(\d+)[, ]+\s*(\d+)[, ]+\s*(\d+)/);
  if(!m)return '#172b29';
  const y=.2126*Number(m[1])+.7152*Number(m[2])+.0722*Number(m[3]);return y<=140?'#ffffff':'#172b29';
}
function setAsPlain(text,content,x,y,fs){
  const lines=content.split('\n');
  if(lines.length===1){text.textContent=content;return}
  const appearance=globalThis.sketchAppearanceText;
  if(appearance?.create?.(text,content))return;
  for(const [i,line] of lines.entries()){
    const t=svg('tspan');t.setAttribute('x',x);t.setAttribute('y',fmt(y+(i-(lines.length-1)/2)*fs*1.18));t.textContent=line||'\u200b';text.append(t);
  }
}
lf.addEventListener('submit',e=>{
  e.preventDefault();const n=pending?.n,doc=pending?.doc,content=lval.value.replace(/\r\n?/g,'\n');
  if(!content.trim()){lerr.textContent='请先输入标签；取消不会改动图稿。';lval.focus();return}
  if(content.length>500||content.split('\n').length>8){lerr.textContent='这次最多添加 8 行、500 个字符。';return}
  if(root!==doc||!valid(n)||blocked(n)||pairAt(n)){lerr.textContent='图稿或选中图形已变动，请取消后重试。';return}
  const parent=n.parentNode,after=n.nextSibling,old=current(),g=svg('g'),text=svg('text');
  try{
    const b=frameCenter(n),x=fmt(b.x),y=fmt(b.y),fs=Number(fmt(constrain(b.h*.37,9,22)));
    if(root.querySelectorAll('*').length+3+content.split('\n').length>globalThis.sketchNodeLimit||old.length+content.length*8+1000>svgLimit)throw Error('图稿快达到可保存上限，请先精简画布。');
    attr(g,groupMark,'1');attr(g,nativeGroup,'1');attr(g,'data-sketch-label-default','带标签图形');
    attr(text,textMark,'1');attr(text,'text-anchor','middle');attr(text,'dominant-baseline','central');attr(text,'font-family','sans-serif');
    attr(text,'font-size',fs);attr(text,'fill',contrast(n));attr(text,'stroke','none');attr(text,'x',x);attr(text,'y',y);
    setAsPlain(text,content,x,b.y,fs);
    parent.insertBefore(g,n);g.append(n,text);alignPair({g,frame:n,text});
    select(g);snap(old);refresh();ld.close();notify('已添加附着标签。双击文字可修改；可一步撤销。');
  }catch(ex){
    if(n.parentNode===g){parent.insertBefore(n,after?.parentNode===parent?after:null);g.remove();select(n)}
    lerr.textContent=ex.message||'暂时无法添加标签。';
  }
});
lval.addEventListener('input',()=>{lerr.textContent=''});
lval.addEventListener('keydown',e=>{if(!e.isComposing&&(e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();lf.requestSubmit()}});
function hit(e){
  let n=e.target?.closest?.(shapeHit);
  if(!valid(n)&&e.clientX!=null)n=document.elementFromPoint(e.clientX,e.clientY)?.closest?.(shapeHit);
  return valid(n)?n:null;
}
function double(e){
  if(modal()||stage.dataset.layoutFrame==='true')return false;
  const raw=hit(e);if(!raw||blocked(raw))return false;
  const n=pick(raw,e),p=pairNear(n);
  if(p){labelFor(p.g);return true}
  if(n.localName==='g'&&n.contains(raw)&&regular(n)){
    scope=n;const child=pick(raw,e,false);select(child!==n?child:null);
    syncUI();notify('已进入 '+label(n)+'。可直接编辑子项；按 Esc 返回。');stage.focus({preventScroll:true});return true;
  }
  if(frames.has(n.localName)){labelFor(n);return true}
  const txt=n.closest('text');
  if(txt&&globalThis.sketchAppearanceText?.isManaged?.(txt)){openExisting(txt);return true}
  return false;
}
globalThis.sketch14Double=double;
globalThis.sketch14Fields=(n,host)=>{
  const p=pairNear(n);
  if(p&&!blocked(p.g)){
    const box=E('div',null,'b14-captions');
    box.append(B('b14-edit-label','编辑附着标签',()=>openExisting(p.text)));
    if(n!==p.frame)box.append(B('b14-edit-frame','调整形状',()=>{select(p.frame);notify('已选中形状，改动时附着文字会跟着走。')}));
    else box.append(B('b14-select-pair','选形状和文字',()=>select(p.g)));
    box.append(B('b14-remove-label','移除标签',()=>{select(p.text);removeSelected()}));
    host.append(box);
  }else if(valid(n)&&frames.has(n.localName)&&!blocked(n)){
    const box=E('div',null,'b14-captions');
    box.append(B('b14-add-label','添加附着标签…',()=>labelFor(n),'也可双击矩形或椭圆添加'));host.append(box);
  }
};

const context=E('div',null,'b14-popup b14-context');context.id='b14-context';context.hidden=true;context.setAttribute('role','menu');context.setAttribute('aria-label','对象操作');
document.body.append(context);
function panelPosition(p,x,y){
  p.style.left='0';p.style.top='0';const {width,height}=p.getBoundingClientRect();
  p.style.left=constrain(x,6,Math.max(6,innerWidth-width-6))+'px';p.style.top=constrain(y,6,Math.max(6,innerHeight-height-6))+'px';
}
function closeContext(focus=false){
  if(context.hidden)return;
  context.hidden=true;menuSubject=null;
  if(focus)stage.focus({preventScroll:true});
}
function closeMenus(e){
  if(!context.hidden&&!context.contains(e.target))closeContext();
  if(!advancedMenu.hidden&&!advancedMenu.contains(e.target)&&!advancedToggle.contains(e.target))closeAdvanced();
}
function showContext(e,raw,layer=false){
  if(modal()||(!layer&&(stage.dataset.drawTool!=='select'||globalThis.sketchConnectorActive?.()))||!valid(raw))return false;
  const hit=layer?raw:pick(raw,e),n=globalThis.sketch14Atomic(hit),ns=globalThis.sketchLayoutMembers?.()||[];
  if(!valid(n)||blocked(hit)||blocked(n)){eat(e);closeContext();notify('这个对象已锁定或隐藏，不能移动、复制或删除。');return true;}
  eat(e);closeAdvanced();
  const keep=ns.length>1&&ns.some(q=>q===n||q.contains(n));
  if(!keep)select(n);
  menuSubject={doc:root,n,keep,items:keep?ns.slice():null};
  context.replaceChildren();
  const list=[
    ...(pair(n)?[['edit','编辑附着标签']]:[]),['copy','复制'],['duplicate','原位复制 · Ctrl+D'],['paste','粘贴'],
    ['up','上移一层'],['down','下移一层'],['front','置顶'],['back','置底'],['delete','删除']
  ];
  for(const [k,txt] of list){
    const item=B('b14-context-'+k,txt,()=>{
      const m=menuSubject;closeContext(true);if(!m||m.doc!==root||!valid(m.n)||blocked(m.n))return;
      if(m.keep){const live=globalThis.sketchLayoutMembers?.()||[];
        if(live.length!==m.items.length||!m.items.every(x=>live.includes(x)))return;
      }else if(selected!==m.n)return;
      if(k==='delete'){removeSelected();return}
      if(k==='edit'){labelFor(m.n);return}
      globalThis.sketchObjectActions?.run(k);
    });
    item.setAttribute('role','menuitem');item.tabIndex=-1;
    item.disabled=(k==='paste'&&!globalThis.sketchObjectActions?.hasPaste())||(k==='delete'&&keep)||(k==='edit'&&keep);
    if(k==='delete'){item.className='b14-danger';if(keep)item.title='请取消多选，分别删除对象。';}
    context.append(item);
  }
  context.hidden=false;
  const r=e.target?.getBoundingClientRect?.()||stage.getBoundingClientRect(),x=e.clientX||r.left,y=e.clientY||r.bottom;
  panelPosition(context,x,y);context.querySelector('button:not(:disabled)')?.focus({preventScroll:true});return true;
}
stage.addEventListener('contextmenu',e=>{const n=hit(e);if(n)showContext(e,n)},true);
globalThis.sketch14LayerContext=(e,n)=>showContext(e,n,true);
function keyMenu(e,p,close,items){
  if(e.key==='Escape'){eat(e);close(true);return}
  if(e.key==='Tab'){close();return}
  if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
  const a=items(),i=a.indexOf(document.activeElement);if(!a.length)return;
  eat(e);a[e.key==='Home'?0:e.key==='End'?a.length-1:(i+(e.key==='ArrowUp'?-1:1)+a.length)%a.length]?.focus();
}
context.addEventListener('keydown',e=>keyMenu(e,context,closeContext,()=>[...context.querySelectorAll('button:not(:disabled)')]));
window.addEventListener('keydown',e=>{
  if(modal()||isInput(e.target)||e.defaultPrevented||e.target?.closest?.('.vp-editor,.b14-popup'))return;
  if(e.key==='Escape'&&scope){eat(e);leave();return}
  if((e.key==='ContextMenu'||e.key==='F10'&&e.shiftKey)&&selected&&valid(selected)&&
     (stage.contains(e.target)||e.target?.closest?.('#layers'))){showContext(e,selected,true)}
},true);

const advancedIDs=['source','art-launcher','personal-launcher','drafts','fidelity','agent','agent-batch','agent-structure','science-batch','photo14-open','flow-text','academic-open'];
const advancedMenu=E('div',null,'b14-popup b14-advanced');advancedMenu.id='b14-advanced';advancedMenu.hidden=true;
advancedMenu.setAttribute('role','group');advancedMenu.setAttribute('aria-label','高阶工具');
const advancedItems=E('div',null,'b14-advanced-items'), hint=E('small','图稿默认在本机。可以固定这些按钮，方便反复使用。');
const pins=B('b14-advanced-pin','固定到顶部',()=>{advancedPinned=!advancedPinned;savePref('advancedPinned',advancedPinned);arrange();closeAdvanced(true)});
advancedMenu.append(advancedItems,hint,pins);document.body.append(advancedMenu);
const advancedToggle=B('b14-advanced-toggle','高阶工具 ▾',()=>{if(advancedMenu.hidden){
  closeContext();advancedMenu.hidden=false;advancedToggle.setAttribute('aria-expanded','true');
  const r=advancedToggle.getBoundingClientRect();panelPosition(advancedMenu,r.right-advancedMenu.offsetWidth,r.bottom+6);
  advancedMenu.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
}else closeAdvanced(true)});
advancedToggle.setAttribute('aria-controls',advancedMenu.id);advancedToggle.setAttribute('aria-expanded','false');
nav.append(advancedToggle);
let advancedPinned=stored('advancedPinned');
function arrange(){
  const target=advancedPinned?nav:advancedItems;
  for(const id of advancedIDs){
    const b=document.getElementById(id),item=id==='drafts'?b?.closest('.drafts-tools')||b:b;
    if(item&&item.parentElement!==target)target.append(item);
  }
  pins.textContent=advancedPinned?'收起到高阶工具':'固定到顶部';
  hint.textContent=advancedPinned?'工具已固定；可收回达到最简视图。':'图稿默认在本机。可以固定这些按钮，方便反复使用。';
}
function closeAdvanced(focus=false){advancedMenu.hidden=true;advancedToggle.setAttribute('aria-expanded','false');if(focus)advancedToggle.focus({preventScroll:true})}
advancedMenu.addEventListener('keydown',e=>keyMenu(e,advancedMenu,closeAdvanced,()=>[...advancedMenu.querySelectorAll('button:not(:disabled)')]));
advancedItems.addEventListener('click',e=>{
  if(!e.target.closest('button'))return;
  // Keep the menu visible while a dialog is modal so its original launcher can
  // recover focus; the dialog's normal keyboard escape behavior is preserved.
  if(!modal())closeAdvanced(true);
});
window.addEventListener('pointerdown',closeMenus,true);
window.addEventListener('resize',()=>{closeContext();closeAdvanced()});
// Updating an inspector can clamp an inner panel's scroll asynchronously. That
// must not dismiss a just-opened context menu on the drawing.
window.addEventListener('scroll',e=>{if(e.target===document||e.target===stage){closeContext();closeAdvanced()}},true);

const start=E('section',null,'b14-start'),sh=E('h3','从哪里开始？'),choices=E('div',null,'b14-start-choices');
sh.id='b14-start-heading';start.id='b14-start';start.setAttribute('aria-labelledby',sh.id);
const startText=E('p','选一种方式开始。切换时会保留现有确认步骤。');
const startTop=E('div',null,'b14-start-heading');
let forceStart=false,dismiss=stored('dismissWelcome'),baseWasInitial=true;
function dismissStart(){dismiss=true;forceStart=false;if(baseWasInitial)savePref('dismissWelcome',true);syncUI();}
const shut=B('b14-start-dismiss','隐藏',()=>{dismissStart();starter.focus({preventScroll:true})});
const starter=B('b14-start-toggle','快速开始',()=>{if(start.hidden){forceStart=true;dismiss=false;syncUI();start.querySelector('button[data-start]')?.focus({preventScroll:true})}else dismissStart()});
starter.setAttribute('aria-controls',start.id);starter.setAttribute('aria-expanded','false');nav.insertBefore(starter,nav.firstElementChild);
const options=[
  ['blank','新画一张','在空白画布上画形状','new-canvas'],
  ['template','从模板开始','先填内容，再拖动细改','templates'],
  ['open','打开现有 SVG','继续编辑你已经画好的图','open']
];
for(const [id,title,subtitle,target] of options){
  const b=B('b14-start-'+id,null,()=>$(target)?.click());
  b.dataset.start=id;b.append(E('strong',title),E('small',subtitle));choices.append(b);
}
startTop.append(sh,shut);start.append(startTop,startText,choices);
const intro=$('beginnerTools');intro?.before(start);
function syncUI(){
  if(root!==seenDoc){seenDoc=root;scope=null;baseWasInitial=false;dismiss=false;forceStart=false;closeContext()}
  if(scope&&!regular(scope))scope=null;
  allGroups.setAttribute('aria-pressed',String(whole));
  enter.hidden=!regular(selected)||selected===scope;
  exit.hidden=!scope;crumb.hidden=!scope;if(scope)crumb.textContent='组内：'+label(scope);
  const blank=!Array.from(root.children).some(n=>n.matches(shapeHit+',svg'));
  start.hidden=dismiss||!forceStart&&!!selected||!forceStart&&!blank&&!(baseWasInitial&&!globalThis.sketchHasUnsaved?.());
  starter.setAttribute('aria-expanded',String(!start.hidden));
  intro?.classList.toggle('b14-short-intro',!start.hidden);
}
globalThis.sketch14UI=syncUI;
syncUI();arrange();syncCaptions(root);
// Some launchers attach after their capability checks. Leave core buttons alone,
// and tuck only known advanced launchers into the menu when they arrive.
new MutationObserver(arrange).observe(nav,{childList:true});
})();
