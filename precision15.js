/* v1.5 precision tools. All handles and formula controls are editor chrome; only
   ordinary SVG shape coordinates and text runs are written to the artwork. */
;(() => {
'use strict';
const stage=$('stage'), fieldsBox=$('fields');
if (!stage || !fieldsBox) return;
const make=(tag,cls,label)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(label!==undefined)n.textContent=label;return n};
const makeSvg=(tag)=>document.createElementNS(NS,tag);
const button=(cls,label)=>{const b=make('button',cls,label);b.type='button';return b};
const symbols=Object.assign(Object.create(null),{
 alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ε',varepsilon:'ϵ',zeta:'ζ',eta:'η',theta:'θ',vartheta:'ϑ',iota:'ι',
 kappa:'κ',lambda:'λ',mu:'μ',nu:'ν',xi:'ξ',omicron:'ο',pi:'π',rho:'ρ',sigma:'σ',tau:'τ',upsilon:'υ',phi:'φ',
 varphi:'ϕ',chi:'χ',psi:'ψ',omega:'ω',Gamma:'Γ',Delta:'Δ',Theta:'Θ',Lambda:'Λ',Xi:'Ξ',Pi:'Π',Sigma:'Σ',
 Upsilon:'Υ',Phi:'Φ',Psi:'Ψ',Omega:'Ω',pm:'±',times:'×',cdot:'·',circ:'°',to:'→',rightarrow:'→',
 leftrightarrow:'↔',le:'≤',ge:'≥',approx:'≈',infty:'∞',angstrom:'Å'
});
// Explicit conversion only (not a TeX renderer). Return a source index for each
// UTF-16 unit so italic/bold/colour outside and inside an expression survive.
function parseFormula(src){
  if(src.length>30000)throw Error('表达式过长，请分段转换。');
  const out={text:'',source:[],spans:[]};let i=0,math=false,consumed=false;
  // In prose, dollar pairs delimit the portions to convert; standalone input
  // without a dollar delimiter is interpreted as one shorthand expression.
  let delimited=false;
  for(let j=0;j<src.length;j++){if(src[j]==='\\'){j++;continue;}if(src[j]==='$'){delimited=true;break;}}
  const next=()=>String.fromCodePoint(src.codePointAt(i)),end=()=>i>=src.length;
  const emit=(s,at,literal=false)=>{
    out.text+=s;
    for(let j=0;j<s.length;j++)out.source.push(at+(literal?j:0));
  };
  function atom(){
    if(end())throw Error('公式缺少内容。');
    const at=i,ch=next();i+=ch.length;
    if(ch!=='\\'){emit(ch,at,true);return;}
    if(end())throw Error('反斜线后缺少符号名。');
    const x=next();
    if(/[A-Za-z]/.test(x)){
      const s=i;while(i<src.length && /[A-Za-z]/.test(src[i]))i++;
      const name=src.slice(s,i);
      if(!Object.hasOwn(symbols,name))throw Error('不支持命令 \\'+name+'；原文字未改变。');
      emit(symbols[name],at);
    } else {
      const escapes={' ':' ', ',':'\u2009', ';':'\u2005','$':'$','_':'_','^':'^','{':'{','}':'}','\\':'\\'};
      if(!Object.hasOwn(escapes,x))throw Error('不支持这个转义符。');
      i+=x.length;emit(escapes[x],at);
    }
    consumed=true;
  }
  while(!end()){
    const c=src[i];
    if(c==='$'){
      if(src[i+1]==='$')throw Error('仅支持行内 $...$；不支持 $$ 块公式。');
      math=!math;i++;consumed=true;continue;
    }
    if(delimited&&!math){
      const at=i;
      if(c==='\\'&&src[i+1]==='$'){emit('$',i);i+=2;consumed=true;}
      else if(c==='\\'&&src[i+1]==='\\'){emit('\\\\',i,true);i+=2;}
      else {const v=next();i+=v.length;emit(v,at,true);}
      continue;
    }
    if(c==='_'||c==='^'){
      const begin=out.text.length;
      if(!begin || /\s$/u.test(out.text))throw Error('上下标前需要一个字符，如 T_g。');
      i++;
      if(src[i]==='{'){
        i++;
        while(!end() && src[i]!=='}'){
          if(/[$^_{\n\r]/.test(src[i]))throw Error('上下标内不支持嵌套、换行或 $。');
          atom();
        }
        if(src[i]!=='}')throw Error('上下标缺少右花括号 }。');
        i++;
      } else {
        if(end()||/[\s$^_{}]/.test(src[i]))throw Error('上下标内容为空；多字符请使用花括号。');
        atom();
      }
      if(out.text.length===begin)throw Error('上下标内容不能为空。');
      out.spans.push({start:begin,end:out.text.length,kind:c==='_'?'sub':'super'});consumed=true;
    } else if(c==='{'||c==='}')throw Error('花括号只用于上下标；字面花括号请转义。');
    else atom();
  }
  if(math)throw Error('行内公式的 $ 没有配对。');
  out.changed=consumed;return out;
}
const richDialog=document.querySelector('body > dialog#ap14-text-dialog'),area=richDialog?.querySelector('#ap14-text-value');
if(richDialog && area){
  const row=make('div','p15-formula-row'),b=button('p15-formula-button','转换公式'),example=make('small','','选中文字或转换全文；可输入 T_g、10^{-5}、\\Delta T。正文混排时把公式放在 $...$ 内。');
  b.id='p15-formula';b.setAttribute('aria-describedby','p15-formula-help');example.id='p15-formula-help';
  b.onpointerdown=e=>e.preventDefault();
  b.onclick=()=>{
    const note=richDialog.querySelector('#ap14-text-error'),s=area.selectionStart,t=area.selectionEnd,start=s===t?0:s,end=s===t?area.value.length:t;
    try {
      const model=parseFormula(area.value.slice(start,end));
      if(!model.changed){note.textContent='未发现上下标或公式命令。ΔT 等原生字符可直接使用。';return;}
      if(!globalThis.sketchAppearanceText?.applyShorthand?.(model,start,end))throw Error('无法在当前文字片段应用公式。');
    } catch(ex){note.textContent=ex.message;}
  };
  row.append(b,example);area.closest('label').after(row);
}

const num='[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?';
const numberRE=new RegExp(num,'y');
const safeNumber=v=>Number.isFinite(v)&&Math.abs(v)<1e12;
const print=v=>String(v===0?0:v);
const geoBlocked=n=>!n||!root?.contains(n)||globalThis.sketchObjectPickBlocked?.(n)||
  !!n.closest('defs,marker,symbol,mask,clipPath,pattern,filter,[data-sketch-connector],[data-sketch-branch],[data-sketch-branch-stem]')||
  !!globalThis.sketchIsConnector?.(n);
// Strict scanner, so a complex imported path is left untouched, never partially
// parsed and overwritten. Coordinates support SVG exponents and minus separators.
function geometry(n){
  if(geoBlocked(n))return null;
  const type=n.localName;
  if(!['polygon','polyline','path'].includes(type))return null;
  const attr=type==='path'?'d':'points',raw=n.getAttribute(attr)||'';
  if(raw.length>24000||n.style?.getPropertyValue(attr))return null;
  let pos=0;const ws=()=>{while(/[ \t\r\n]/.test(raw.charAt(pos)) && pos<raw.length)pos++};
  function read(first=false){
    ws();if(!first&&raw[pos]===','){pos++;ws();}
    numberRE.lastIndex=pos;const m=numberRE.exec(raw);if(!m)throw Error('unsupported geometry');
    pos=numberRE.lastIndex;const v=Number(m[0]);if(!safeNumber(v))throw Error('non-finite point');return v;
  }
  const pair=first=>({x:read(first),y:read()});
  try {
    ws();let points=[],cmd=null;
    if(type==='path'){
      if(!['M','m'].includes(raw[pos++]))return null;
      points.push(pair(true));ws();const op=raw[pos++];if(!['Q','q','C','c'].includes(op))return null;
      cmd=op.toUpperCase();
      for(let j=0;j<(cmd==='C'?3:2);j++){
        const p=pair(j===0);
        if(op!==cmd){p.x+=points[0].x;p.y+=points[0].y;}
        if(!safeNumber(p.x)||!safeNumber(p.y))return null;points.push(p);
      }
      ws();if(pos!==raw.length)return null;
    } else {
      while(pos<raw.length){points.push(pair(!points.length));if(points.length>256)return null;ws();}
      if(points.length<(type==='polygon'?3:2))return null;
    }
    return {points,cmd,attr,raw};
  } catch{return null;}
}
function serialize(model){
  const ps=model.points.map(p=>print(p.x)+' '+print(p.y));
  return model.cmd?'M'+ps[0]+' '+model.cmd+ps.slice(1).join(' '):ps.join(', ');
}
const overlay=make('div','p15-geometry-overlay'),guides=makeSvg('svg');guides.setAttribute('aria-hidden','true');
overlay.id='p15-geometry-overlay';overlay.hidden=true;overlay.setAttribute('aria-label','顶点和弧度拖柄');
const guide=makeSvg('path');guides.append(guide);overlay.append(guides);document.body.append(overlay);
const inspector=make('div','p15-geometry-inspector'),toggle=button('p15-geometry-toggle','编辑顶点');
toggle.id='p15-edit-points';inspector.hidden=true;
const hint=make('small','','拖圆点改顶点，拖菱形改弧度。键盘：Tab 到拖柄，PageUp / PageDown 换点，方向键微调，Shift 加速。');
inspector.append(toggle,hint);fieldsBox.after(inspector);
let active=true,shown=null,handles=[],gesture=null,frame=0;
function supports(n){
  return n&&['polyline','polygon','path'].includes(n.localName)&&!geoBlocked(n)&&(globalThis.sketchLayoutMembers?.()?.length||0)<2 &&
    stage.dataset.layoutFrame!=='true'&&(!stage.dataset.drawTool||stage.dataset.drawTool==='select');
}
const isControl=(m,i)=>!!m.cmd&&i>0&&i<m.points.length-1;
toggle.onclick=()=>{if(gesture)finish(null,true);active=!active;schedule();};
function currentMatrix(n){
  const m=n.getScreenCTM();return m&&[m.a,m.b,m.c,m.d,m.e,m.f,m.a*m.d-m.b*m.c].every(Number.isFinite)&&Math.abs(m.a*m.d-m.b*m.c)>1e-14?m:null;
}
const point=(m,x,y)=>new DOMPoint(x,y).matrixTransform(m);
function handle(i){
  const h=button('p15-point','');h.dataset.p15Index=i;h.tabIndex=i===0?0:-1;
  h.addEventListener('focus',()=>{for(const k of handles)k.tabIndex=k===h?0:-1;});
  h.addEventListener('keydown',e=>{
    if(gesture||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key==='PageUp'||e.key==='PageDown'){
      e.preventDefault();e.stopPropagation();handles[(i+handles.length+(e.key==='PageDown'?1:-1))%handles.length]?.focus({preventScroll:true});return;
    }
    const dirs={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    if(!Object.hasOwn(dirs,e.key))return;
    e.preventDefault();e.stopPropagation();
    const n=selected,m=supports(n)&&geometry(n);if(!m||!m.points[i])return;
    const [dx,dy]=dirs[e.key],step=e.shiftKey?10:1,p=m.points[i],x=p.x+dx*step,y=p.y+dy*step;
    if(!safeNumber(x)||!safeNumber(y))return;
    const before=current();p.x=x;p.y=y;n.setAttribute(m.attr,serialize(m));snap(before);refresh();schedule();
  });
  h.addEventListener('pointerdown',e=>{
    if(gesture||e.button!==0||e.isPrimary===false)return;
    const n=selected,model=supports(n)&&geometry(n),m=model&&currentMatrix(n);
    if(!m||!model.points[i])return;
    e.preventDefault();e.stopPropagation();const initial=point(m.inverse(),e.clientX,e.clientY);
    const seed={...model.points[i]};
    gesture={n,doc:root,id:e.pointerId,h,i,initial,seed,model,before:current(),dirty:false};
    try{h.setPointerCapture(e.pointerId);}catch{finish(null,true);}
  });
  h.addEventListener('pointermove',e=>{
    const d=gesture;if(!d||d.id!==e.pointerId||d.h!==h)return;
    e.preventDefault();
    const m=supports(d.n)&&d.n===selected&&d.doc===root&&currentMatrix(d.n);
    if(!m){finish(e,true);return;}
    const q=point(m.inverse(),e.clientX,e.clientY),x=d.seed.x+q.x-d.initial.x,y=d.seed.y+q.y-d.initial.y;
    if(!safeNumber(x)||!safeNumber(y)){finish(e,true);return;}
    // Dragging is relative to where the user grabbed the handle; no jump on press.
    const p=d.model.points[d.i];if(Math.abs(p.x-x)<1e-9&&Math.abs(p.y-y)<1e-9)return;
    p.x=Number(x.toPrecision(12));p.y=Number(y.toPrecision(12));d.dirty=true;
    writeGesture(d);schedule();
  });
  h.addEventListener('pointerup',e=>finish(e,false));
  h.addEventListener('pointercancel',e=>finish(e,true));
  h.addEventListener('lostpointercapture',e=>finish(e,true));
  return h;
}
function writeGesture(d){
  const p=d.model.points[d.i],back=Math.abs(p.x-d.seed.x)<1e-8&&Math.abs(p.y-d.seed.y)<1e-8;
  d.n.setAttribute(d.model.attr,back?d.model.raw:serialize(d.model));globalThis.sketchSyncConnectors?.();
}
function finish(event,cancel){
  const d=gesture;if(!d||(event&&d.id!==event.pointerId))return;gesture=null;
  try{if(d.h.hasPointerCapture(d.id))d.h.releasePointerCapture(d.id);}catch{}
  if(d.doc===root&&root.contains(d.n)&&d.dirty){
    if(cancel||selected!==d.n||!supports(d.n)){d.n.setAttribute(d.model.attr,d.model.raw);globalThis.sketchSyncConnectors?.();}
    else if(d.n.getAttribute(d.model.attr)!==d.model.raw){snap(d.before);refresh();notify('已微调顶点，可一步撤销。');}
  }
  schedule();
}
function schedule(){if(!frame)frame=requestAnimationFrame(render);}
function render(){
  frame=0;
  const n=selected,model=supports(n)&&geometry(n),modal=!!document.querySelector('dialog[open]');
  if(gesture && (!model||gesture.n!==n||modal))finish(null,true);
  inspector.hidden=!model;toggle.setAttribute('aria-pressed',String(active));toggle.textContent=active?'顶点编辑：开':'顶点编辑：关';
  hint.hidden=!active;
  const m=model&&currentMatrix(n),ok=model&&active&&!modal&&m;
  overlay.hidden=!ok;
  if(!ok){shown=null;return;}
  const r=stage.getBoundingClientRect();
  Object.assign(overlay.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
  if(shown!==n||handles.length!==model.points.length){
    for(const h of handles)h.remove();handles=[];shown=n;
    for(let i=0;i<model.points.length;i++){const h=handle(i);handles.push(h);overlay.append(h);}
  }
  const pp=model.points.map(p=>{const q=point(m,p.x,p.y);return {x:q.x-r.left,y:q.y-r.top};});
  for(let i=0;i<pp.length;i++){
    const h=handles[i],control=isControl(model,i),desc=(control?'弧度控制点 ':'顶点 ')+(i+1);
    h.setAttribute('aria-label',desc);h.title=desc;h.classList.toggle('p15-control',control);h.style.left=pp[i].x+'px';h.style.top=pp[i].y+'px';
  }
  const xy=i=>pp[i].x+' '+pp[i].y;
  guide.setAttribute('d',model.cmd?'M'+xy(0)+' L'+xy(1)+' M'+xy(pp.length-2)+' L'+xy(pp.length-1):'');
}
window.addEventListener('blur',()=>finish(null,true));
window.addEventListener('keydown',e=>{if(gesture&&e.key==='Escape'){e.stopImmediatePropagation();e.preventDefault();finish(null,true);}},true);
const watch=new MutationObserver(schedule);
watch.observe(stage,{subtree:true,childList:true,attributes:true});
new MutationObserver(schedule).observe($('selected'),{childList:true});
for(const d of document.querySelectorAll('dialog'))new MutationObserver(schedule).observe(d,{attributes:true,attributeFilter:['open']});
window.addEventListener('sketch-viewport-change',schedule);window.addEventListener('scroll',schedule,true);window.addEventListener('resize',schedule);
if('ResizeObserver'in window)new ResizeObserver(schedule).observe(stage);
schedule();
})();
