/* v1.4: visual attributes and lossless scientific text editing. Controls and
   previews stay in HTML; documents contain only static SVG presentation. */
;(() => {
'use strict';
const inspector=$('fields'), stage=$('stage'), palette=$('art-palette');
if(!inspector||!stage)return;
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
const svg=(tag)=>document.createElementNS(NS,tag), allowed='rect,circle,ellipse,path,polygon,polyline,line,text,tspan,use';
const noEdit='defs,clipPath,mask,marker,pattern,symbol,filter';
const textPick=n=>n?.closest?.('text')||null;
const valid=n=>!!(root?.contains(n)&&n!==root&&!n.closest(noEdit)&&!globalThis.sketchObjectPickBlocked?.(n));
const bound=n=>!!(n?.hasAttribute('data-sketch-link-label')||globalThis.sketchIsConnector?.(n));
const b=(id,s,label,action)=>{const n=el('button','',s);n.type='button';if(id)n.id=id;n.setAttribute('aria-label',label||s);n.title=label||s;if(action)n.onclick=action;return n};
const say=m=>notify(m);
const spaceNS='http://www.w3.org/XML/1998/namespace';
const rich='data-sketch-rich',lineMark='data-sketch-line',runMark='data-sketch-run',SPACE='xml:space';
const isManaged=n=>textPick(n)?.getAttribute(rich)==='1';
const nfmt=v=>String(Number(Number(v).toPrecision(11)));
const property=(n,k)=>n.style?.getPropertyValue(k)||n.getAttribute(k)||'';
function write(n,k,v){
 if(n.style?.getPropertyValue(k))n.style.removeProperty(k);
 if(n.hasAttribute('style')&&!n.style.length)n.removeAttribute('style');
 if(v===null)n.removeAttribute(k);else n.setAttribute(k,String(v));
}
const action=(n,k,v,reason)=>{if(!valid(n)||n!==selected)return;const before=current();write(n,k,v);snap(before);refresh();say(reason+'，可撤销。')};
const dashOn=n=>getComputedStyle(n).strokeDasharray!=='none';
const rgb=s=>{
 if(/^#[\da-f]{6}$/i.test(s))return s.toLowerCase();
 const m=/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s]+([\d.]+))?\s*\)$/i.exec(s);
 return m?'#'+m.slice(1,4).map(x=>Math.max(0,Math.min(255,Number(x))).toString(16).padStart(2,'0')).join(''):null;
};
let advanced=false;
function paintControl(n,kind,name,enabled){
 const box=el('div','ap14-color-cell'),lbl=el('label','ap14-paint-label',name),pick=el('input'),sw=getComputedStyle(n).getPropertyValue(kind),hex=rgb(sw);
 pick.type='color';pick.id='ap14-'+kind;pick.setAttribute('aria-label',name+'拾色器');pick.value=hex||(kind==='fill'?'#2a5d4b':'#1e3e33');
 pick.disabled=!enabled;pick.title=hex||sw;
 const no=b('ap14-none-'+kind,'无',name+'设为无',()=>action(n,kind,'none',name+'已关闭'));no.disabled=!enabled||sw==='none';no.className='ap14-none';
 lbl.append(pick);box.append(lbl,no);
 if(!hex&&sw!=='none'&&enabled)box.append(el('small','ap14-paint-type',sw.includes('url(')?'当前是渐变/图案':'当前非纯色'));
 // Only native COLOR acceptance, not the tentative values reported by an open picker,
 // writes a history entry. Cancelling a system picker never dirties the document.
 pick.onchange=()=>action(n,kind,pick.value,'已修改'+name);
 return box;
}
let slider=null;
function finishRange(revert=false){
 const d=slider;if(!d)return;slider=null;
 if(!root?.contains(d.n))return;
 if(revert){if(d.attr===null)d.n.removeAttribute(d.k);else d.n.setAttribute(d.k,d.attr);if(d.st===null)d.n.removeAttribute('style');else d.n.setAttribute('style',d.st);globalThis.sketchSyncConnectors?.();}
 else if(current()!==d.before){snap(d.before);say('已调整'+d.title+'，可撤销。')}
 if(d.i.isConnected){d.out.textContent=d.i.value+d.suffix}
}
function makeRange(n,k,title,max,start,step,unit,valueFmt){
 const l=el('label','ap14-slider',title),o=el('output','',String(start)+unit),i=el('input');
 i.type='range';i.id='ap14-'+k;i.setAttribute('aria-label',title);i.min='0';i.max=String(max);i.step=String(step);i.value=String(start);
 l.append(o,i);i.oninput=()=>{
  if(!valid(n)||selected!==n){finishRange(true);return}
  if(slider?.i!==i){finishRange();slider={i,n,k,attr:n.getAttribute(k),st:n.getAttribute('style'),before:current(),title,out:o,suffix:unit}}
  write(n,k,nfmt(valueFmt(Number(i.value))));o.textContent=i.value+unit;globalThis.sketchSyncConnectors?.();
 };
 i.onchange=()=>{if(!slider){i.oninput();}finishRange();if(selected===n&&valid(n)){const old=document.getElementById(k==='rx'?'obj-rx':'obj-opacity');if(old)old.value=String(valueFmt(Number(i.value)));}};
 i.onpointercancel=()=>{if(slider?.i===i){finishRange(true);refresh()}};
 i.onblur=()=>{if(slider?.i===i)finishRange()};
 i.onkeydown=e=>{if(e.key==='Escape'&&slider?.i===i){e.stopPropagation();finishRange(true);refresh()}};
 return l;
}
function selectedFont(n,k,value){
 if(!valid(n)||selected!==n)return;
 const ch=n.localName==='text'?[...n.querySelectorAll('tspan')].filter(t=>property(t,k)):[];
 const old=current();write(n,k,value);for(const t of ch)write(t,k,value);snap(old);refresh();say('整段字体已调整，可撤销。');
}
const bold=(v)=>v==='bold'||Number(v)>=600,italic=v=>/^(italic|oblique)/.test(v);
const pickerStyle=(name,active,fn,id)=>{const n=b(id,name,undefined,fn);n.type='button';n.setAttribute('aria-pressed',String(active));return n};
function anchorCode(v){return ['middle','end'].includes(v)?v:'start'}
const alignNames={start:'左对齐',middle:'居中',end:'右对齐'};
function displayLabel(n){const t=textPick(n);return t&&valid(t)?t:null}
globalThis.sketchAppearanceFields=(n,p)=>{
 if(slider?.n===n)finishRange(); // there is no live edit across an inspector rebuild.
 if(!valid(n))return;
 const labels=[...p.querySelectorAll('[data-sketch-field]')], colorLabels=labels.filter(l=>['填充颜色','描边颜色'].includes(l.dataset.sketchField));
 const enabled=n.matches(allowed), canPaint=enabled&&!bound(n);
 const panel=el('fieldset','ap14-panel');panel.id='ap14-appearance';panel.append(el('legend','','外观'));
 if(enabled){const paint=el('div','ap14-paints');paint.append(paintControl(n,'fill','填充',canPaint&&n.localName!=='line'),paintControl(n,'stroke','描边',canPaint));panel.append(paint)}
 if(n.localName==='rect'){
  let gap=50;try{const q=n.getBBox();gap=Math.min(q.width,q.height)/2}catch{}
  const v=Number(n.rx?.baseVal?.value)||0;
  if(gap>0||v>0)panel.append(makeRange(n,'rx','圆角',Math.max(v,gap),v,0.1,'',x=>x));
 }
 const op=Number(getComputedStyle(n).opacity);
 if(!bound(n))panel.append(makeRange(n,'opacity','不透明度',100,Math.round(op*100),1,'%',x=>x/100));
 if(canPaint){
  const on=dashOn(n),d=pickerStyle('虚线',on,()=>{
   const cs=getComputedStyle(n),w=Math.max(.3,parseFloat(cs.strokeWidth)||1),existing=cs.stroke!=='none';
   if(!valid(n)||selected!==n)return;const old=current();
   if(!on&&!existing)write(n,'stroke','#33473d');
   write(n,'stroke-dasharray',on?'none':nfmt(w*3)+' '+nfmt(w*2));snap(old);refresh();say(on?'已切为实线，可撤销。':'已切为虚线，可撤销。');
  },'ap14-dash');panel.append(d);
 }
 const t=displayLabel(n);
 if(t){
  const row=el('div','ap14-type-btns'),cs=getComputedStyle(n);
  row.append(pickerStyle('加粗',bold(cs.fontWeight),()=>selectedFont(n,'font-weight',bold(cs.fontWeight)?'400':'700'),'ap14-bold'),
   pickerStyle('斜体',italic(cs.fontStyle),()=>selectedFont(n,'font-style',italic(cs.fontStyle)?'normal':'italic'),'ap14-italic'));
  if(n===t)for(const [mode,name] of Object.entries(alignNames)){
   const x=pickerStyle(name,anchorCode(cs.textAnchor)===mode,()=>wholeAlign(t,mode),'ap14-align-'+mode);
   x.disabled=!alignable(t);row.append(x);
  }
  const openBtn=b('ap14-text-open','多行 / 上下标 / 科研符号','排版文字：多行、上下标和科研符号',()=>edit(t,n));openBtn.className='ap14-text-open';panel.append(row,openBtn);
 }
 if(palette&&canPaint&&n.localName!=='tspan'){
  const details=el('details','ap14-palette-wrap');details.append(el('summary','','科研配色'));details.open=paletteOpen;details.ontoggle=()=>{paletteOpen=details.open};
  details.append(palette);panel.append(details);
 }
 const pivot=colorLabels[0]||p.querySelector('.obj-geometry');
 if(pivot)p.insertBefore(panel,pivot);else p.append(panel);
 if(colorLabels.length){
  const d=el('details','ap14-advanced');d.id='ap14-advanced';d.open=advanced;d.ontoggle=()=>{advanced=d.open};
  d.append(el('summary','','兼容属性：手动颜色'));for(const l of colorLabels)d.append(l);
  panel.after(d);
 }
};
let paletteOpen=true;


const meta=n=>n?.nodeType===1&&['title','desc'].includes(n.localName);
const charNode=n=>n?.nodeType===3||n?.nodeType===4;
const axes=['x','y','dx','dy','rotate','textLength','lengthAdjust'];
const basicCoord=n=>axes.slice(0,5).every(k=>!n.hasAttribute(k)||(n[k]?.baseVal?.numberOfItems??0)<=1);
const scalar=(n,k)=>{const raw=n.getAttribute(k),v=Number(raw);if(raw!==null&&Number.isFinite(v))return v;if((n[k]?.baseVal?.numberOfItems||0)>0)return n[k].baseVal.getItem(0).value;return 0};
const childText=(n)=>[...n.childNodes].filter(charNode).map(t=>t.data).join('');
const cleanText=s=>String(s).replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g,'').replace(/[\uD800-\uDFFF]/gu,'\ufffd');
const plainLine=s=>s==='\u200b'?'':s;
const attrs=n=>Array.from(n.attributes,a=>[a.name,a.value]);
const put=(n,k,v)=>{if(n.getAttribute(k)!==String(v))n.setAttribute(k,String(v))};
const sourceProps=new Set(('style '+axes.join(' ')+' id data-sketch-select '+lineMark+' '+runMark).split(' '));
function stylePairs(n){
 if(!n)return [];
 return attrs(n).filter(([k])=>!sourceProps.has(k)||k==='style');
}
function copyAttrs(n,pairs){for(const [k,v] of pairs){
 if(k===SPACE)n.setAttributeNS(spaceNS,SPACE,v);
 else if(!k.includes(':'))n.setAttribute(k,v);
}}
const clonedGuard=n=>!n.hasAttribute('id')&&!n.querySelector('[id]')&&!n.querySelector(':not(tspan)')&&!n.hasAttribute('transform')&&
 !n.hasAttribute('clip-path')&&!n.hasAttribute('mask')&&!n.hasAttribute('filter')&&!n.hasAttribute('data-sketch-locked')&&!n.hasAttribute('data-sketch-hidden')&&
 [...n.attributes].every(a=>!a.namespaceURI||a.name===SPACE);
function runsOf(node,skipIndent){
 const r=[];for(const c of node.childNodes){
  if(charNode(c)){
   if(skipIndent&&/^\s*[\n\r]\s*$/.test(c.data)&&node.getAttributeNS(spaceNS,'space')!=='preserve')continue;
   if(c.data)r.push([c.data,[]]);continue;
  }
  if(meta(c)||c.nodeType===8)continue;
  if(c.nodeType!==1||c.localName!=='tspan'||!clonedGuard(c)||c.children.length||axes.some(k=>c.hasAttribute(k)))return null;
  r.push([childText(c),stylePairs(c)]);
 }
 return r;
}
function detectRich(n){
 if(!basicCoord(n)||n.hasAttribute('textLength')||n.hasAttribute('rotate')||n.hasAttribute('dx')||n.hasAttribute('dy'))return null;
 const kids=[...n.children].filter(x=>!meta(x)),dedicated=kids.length&&kids.every(x=>x.localName==='tspan'&&x.getAttribute(lineMark)==='1');
 let rows=false;
 if(kids.length&&kids.every(x=>x.localName==='tspan'&&basicCoord(x)&&clonedGuard(x))&&
  [...n.childNodes].filter(charNode).every(x=>!x.data.trim())){
  const first=kids[0].getAttribute('x')||n.getAttribute('x')||'0';
  rows=dedicated||((kids.length>1||kids[0].hasAttribute('x')||kids[0].hasAttribute('y'))&&
   kids.every((x,i)=>[...x.attributes].every(a=>['x','y','dy',lineMark].includes(a.name))&&(x.getAttribute('x')||first)===first&&
     (!i||(x.hasAttribute('y')||scalar(x,'dy')>0))));
 }
 if(rows){
  const model=[];
  for(const n of kids){
   if(![...n.attributes].every(a=>['x','y','dy',lineMark].includes(a.name)))return null;
   const run=runsOf(n,false);if(!run||(!dedicated&&run.length>1&&n.querySelector('[x],[y],[dx],[dy],[rotate]')))return null;
   if(run.length===1)run[0][0]=plainLine(run[0][0]);
   model.push({pos:attrs(n).filter(([k])=>['x','y','dy'].includes(k)),runs:run});
  }
  return {rows:model,x:kids[0].getAttribute('x')||n.getAttribute('x')||'0',y:kids[0].getAttribute('y')||n.getAttribute('y')||'0'};
 }
 if(kids.some(x=>x.hasAttribute('x')||x.hasAttribute('y')||x.hasAttribute('dx')||x.hasAttribute('dy')))return null;
 const r=runsOf(n,!!kids.length);return r?{rows:[{pos:[],runs:r}],x:n.getAttribute('x')||'0',y:n.getAttribute('y')||'0'}:null;
}
function alignable(n){return !!(valid(n)&&detectRich(n))}
function refsToText(n){ // whole-element attributes can still be edited if someone references it.
 const w=n.closest('text');return w&&valid(w);
}
function fixedEntries(n){
 const out=[];
 function scan(x,path=[]){
  [...x.childNodes].forEach((c,i)=>{
   if(charNode(c)){
    if(!c.data)return;
    if(x.children.length&&/^\s*[\n\r]\s*$/.test(c.data)&&x.getAttributeNS(spaceNS,'space')!=='preserve')return;
    out.push({src:c,path:path.concat(i),buffer:buffer([[c.data,[]]]),seed:c.data});
   }else if(c.nodeType===1&&c.localName==='tspan')scan(c,path.concat(i));
  });
 }
 scan(n);return out;
}
const styId=(r,List)=>{const key=JSON.stringify(r),i=List.findIndex(s=>s.key===key);if(i>=0)return i;List.push({key,pairs:r});return List.length-1};
function buffer(runs,rows=[]){
 const cases=[{key:'[]',pairs:[]}], arr=[];
 let value='';
 for(const [raw,s] of runs){const text=cleanText(raw),k=styId(s,cases);value+=text;for(let i=0;i<text.length;i++)arr.push(text[i]==='\n'?0:k)}
 return {value,marks:arr,cases,rows};
}
function getBuffer(d){
 const r=[];d.rows.forEach((row,i)=>{if(i)r.push(['\n',[]]);r.push(...row.runs)});
 const buf=buffer(r,d.rows);buf.originRows=d.rows;buf.x=d.x;buf.y=d.y;return buf;
}
function richValue(n){
 const r=detectRich(n);return r?r.rows.map(x=>x.runs.map(a=>a[0]).join('')).join('\n'):fixedEntries(n).map(x=>x.src.data).join('');
}
function replacementLine(value,max){return cleanText(value).slice(0,max)}
const visibleWords=(s)=>s.replace(/\s+/g,' ').slice(0,36);
const attrsClean=(r)=>r.filter(([k])=>k!=='data-sketch-select'&&k!=='id');
const scriptKeys=['font-size','baseline-shift'];
const baseAttrs=['data-sketch-base-size','data-sketch-base-shift'];
const baseSource=['data-sketch-size-from','data-sketch-shift-from'];
function mapStyle(buf,k,start,end,type){
 const seen=new Map(),allOn=mode=>{
  const distinct=new Set(),attr=mode==='bold'?'font-weight':'font-style',fallback=getComputedStyle(type).getPropertyValue(attr);
  for(let i=start;i<end;i++)if(buf.value[i]!=='\n')distinct.add(buf.marks[i]||0);
  for(const id of distinct){const temp=svg('tspan');copyAttrs(temp,buf.cases[id].pairs);const val=property(temp,attr)||fallback;if(!(mode==='bold'?bold(val):italic(val)))return false}
  return true;
 };
 const toggle=['bold','italic'].includes(k)&&allOn(k);
 for(let i=start;i<end;i++){
  if(buf.value[i]==='\n')continue;
  const ix=buf.marks[i]||0;if(seen.has(ix)){buf.marks[i]=seen.get(ix);continue;}
  const e=svg('tspan');copyAttrs(e,buf.cases[ix].pairs);
  if(k==='bold'||k==='italic')write(e,k==='bold'?'font-weight':'font-style',k==='bold'?(toggle?'400':'700'):(toggle?'normal':'italic'));
  else if(k==='reset'){
   if(e.getAttribute('data-sketch-script')!=='1'&&type.localName==='tspan'&&(scalar(type,'dy')!==0||property(type,'baseline-shift')))throw Error('导入文本带原生基线坐标；可保留原样，不能用“正常基线”抹掉原始坐标。');
   if(e.getAttribute('data-sketch-script')==='1'){for(let j=0;j<scriptKeys.length;j++){
    const p=scriptKeys[j],v=e.getAttribute(baseAttrs[j]),src=e.getAttribute(baseSource[j]);write(e,p,null);if(src==='style')e.style.setProperty(p,v);else if(src==='attr')e.setAttribute(p,v);
    e.removeAttribute(baseAttrs[j]);e.removeAttribute(baseSource[j]);
   }e.removeAttribute('data-sketch-script');}
   else write(e,'baseline-shift','baseline');
  }else{
   if(e.getAttribute('data-sketch-script')!=='1')for(let j=0;j<scriptKeys.length;j++){
    const p=scriptKeys[j],src=e.style.getPropertyValue(p)?'style':e.hasAttribute(p)?'attr':'none',v=property(e,p);
    if(src!=='none'){e.setAttribute(baseAttrs[j],v);e.setAttribute(baseSource[j],src)}
   }
   e.setAttribute('data-sketch-script','1');write(e,'font-size','70%');write(e,'baseline-shift',k);
  }
  const id=styId(attrs(e),buf.cases);buf.marks[i]=id;seen.set(ix,id);
 }
}
function adjustRows(buf,where,oldValue,newText,erased){
 const lineAt=oldValue.slice(0,where).split('\n').length-1;
 const removedRows=oldValue.slice(where,where+erased).split('\n').length-1;
 const newRows=newText.split('\n').length-1;
 if(removedRows===newRows)return;
 if(buf.rows.length){buf.rows.splice(lineAt+1,removedRows,...Array.from({length:newRows},()=>({pos:[],runs:[]})));}
}
function updateBuffer(buf,v,fromHint,toHint){
 if(v===buf.value)return;
 const old=buf.value,aLen=old.length,bLen=v.length;
 let lead=0,tail=0;
 if(Number.isInteger(fromHint)&&Number.isInteger(toHint)&&fromHint<=toHint&&old.slice(0,fromHint)===v.slice(0,fromHint)&&v.endsWith(old.slice(toHint))&&fromHint+aLen-toHint<=bLen){
  lead=fromHint;tail=aLen-toHint;
 }else{
  while(lead<Math.min(aLen,bLen)&&old[lead]===v[lead])lead++;
  while(tail<Math.min(aLen,bLen)-lead&&old[aLen-1-tail]===v[bLen-1-tail])tail++;
 }
 const piece=v.slice(lead,bLen-tail),before=buf.marks[lead-1],after=buf.marks[aLen-tail],startMark=buf.marks[lead]||0;
 const style=tail+lead<aLen?startMark:before===after?before||0:0; // don't make new characters superscript after a run boundary
 adjustRows(buf,lead,old,piece,aLen-tail-lead);
 buf.marks=[...buf.marks.slice(0,lead),...Array.from({length:piece.length},(_,i)=>piece[i]==='\n'?0:style),...buf.marks.slice(aLen-tail)];buf.value=v;
}
function splitChunks(buf,begin,end,normalizeAnchor){
 const result=[];
 let i=begin;
 while(i<end){const style=buf.marks[i]||0;let j=i+1;while(j<end&&(buf.marks[j]||0)===style)j++;
  const v=buf.value.slice(i,j),p=buf.cases[style]?.pairs||[];
  if(!p.length){result.push(document.createTextNode(v))}
  else{const t=svg('tspan');copyAttrs(t,attrsClean(p));if(normalizeAnchor)write(t,'text-anchor',null);t.setAttribute(runMark,'1');t.append(document.createTextNode(v));result.push(t)}
  i=j;
 }
 return result;
}
function renderRich(n,buf,mode){
 const children=[...n.childNodes].filter(c=>meta(c)||c.nodeType===8);
 n.replaceChildren(...children);n.setAttribute(rich,'1');
 n.setAttributeNS(spaceNS,SPACE,'preserve');
 // Source text's anchor and position remain ordinary SVG values, readable in other editors.
 // Every line starts a new anchored SVG chunk at the same x. dy applies in the base font.
 put(n,'x',buf.x);put(n,'y',buf.y);
 if(mode)write(n,'text-anchor',mode);
 const sameRows=buf.value.split('\n').length===buf.originRows?.length&&!buf.reflow;
 let off=0;const parts=buf.value.split('\n');
 parts.forEach((s,i)=>{
  const row=svg('tspan');row.setAttribute(lineMark,'1');
  if(sameRows)copyAttrs(row,buf.rows[i]?.pos||[]);
  if(!row.hasAttribute('x')||mode)row.setAttribute('x',buf.x);
  if(!i){if(!row.hasAttribute('y'))row.setAttribute('y',buf.y)}
  else if(!row.hasAttribute('y')&&!row.hasAttribute('dy'))row.setAttribute('dy','1.32em');
  const q=splitChunks(buf,off,off+s.length,!!mode);row.append(...(q.length?q:[document.createTextNode('\u200b')]));n.append(row);off+=s.length+1;
 });
}
function matchPath(n,path){for(const k of path)n=n?.childNodes[k];return n||null}
const styled=buf=>buf.marks.some(v=>v!==0);
function writeFixed(fixed,m){for(const [c,d] of fixed){
 const buf=d.buffer;
 if(!styled(buf)){if(c.data!==buf.value)c.data=buf.value}
 else c.replaceWith(...splitChunks(buf,0,buf.value.length,false));
}}
function wholeAlign(n,mode){
 if(!valid(n)||!['start','middle','end'].includes(mode)||!alignable(n))return false;
 if(n===selected&&anchorCode(getComputedStyle(n).textAnchor)===mode&&isManaged(n))return true;
 const model=getBuffer(detectRich(n)),old=current();
 if(!n.children.length){write(n,'text-anchor',mode);}
 else renderRich(n,model,mode);
 snap(old);refresh();say('已'+alignNames[mode]+'，可撤销。');return true;
}
function reposition(n,x,y){
 if(!isManaged(n)||n.localName!=='text'||![x,y].every(Number.isFinite))return false;
 const x1=nfmt(x),y1=nfmt(y),x0=n.getAttribute('x'),y0=n.getAttribute('y');
 if(x1===x0&&y1===y0)return true;
 const px=scalar(n,'x'),py=scalar(n,'y');
 // A moving caption can change parent-space anchor while preserving per-row vertical offsets.
 // Do not round-trip canonical numbers through float32 SVGLength before comparing.
 for(const l of [...n.children].filter(t=>t.getAttribute(lineMark)==='1')){
  put(l,'x',l.getAttribute('x')===x0?x1:nfmt(x+scalar(l,'x')-px));
  if(l.hasAttribute('y'))put(l,'y',l.getAttribute('y')===y0?y1:nfmt(y+scalar(l,'y')-py));
 }
 put(n,'x',x1);put(n,'y',y1);return true;
}
function create(n,value){
 if(n?.localName!=='text')return false;
 const t=replacementLine(value,30000),buf=getBuffer({rows:[{pos:[],runs:[[t,[]]]}],x:n.getAttribute('x')||'0',y:n.getAttribute('y')||'0'});
 renderRich(n,buf,null);return true;
}


const dialog=el('dialog','ap14-rich-dialog');dialog.id='ap14-text-dialog';dialog.setAttribute('aria-labelledby','ap14-text-title');
const heading=el('h2','','科学文字排版');heading.id='ap14-text-title';
const tip=el('p','ap14-tip'),rowPicker=el('label','ap14-pick-row','原图文字片段'),picker=el('select');picker.id='ap14-text-part';rowPicker.append(picker);
const inputLabel=el('label','ap14-textarea-label','文字内容（可换行）'),area=el('textarea');area.id='ap14-text-value';area.rows=4;area.maxLength=30000;inputLabel.append(area);
const options=el('div','ap14-rich-actions'),rangeTools=el('div','ap14-ranges'),alignTools=el('div','ap14-align'),symbols=el('div','ap14-symbols');
const previews=el('div','ap14-rich-preview'),pv=svg('svg');pv.id='ap14-text-preview';pv.setAttribute('role','img');pv.setAttribute('aria-label','实际 SVG 排版预览');previews.append(el('strong','','排版预览'),pv);
const note=el('p','ap14-rich-error');note.id='ap14-text-error';note.setAttribute('role','status');note.setAttribute('aria-live','polite');
const footer=el('footer'),apply=b('ap14-text-apply','应用排版','保存文字排版',applyEdit),cancel=b('ap14-text-cancel','取消','不修改画布',()=>dialog.close());apply.className='primary';footer.append(cancel,apply);
const undo=b('ap14-local-undo','撤回一步','撤回对话框内上一步',()=>localUndo(false)), redo=b('ap14-local-redo','恢复一步','恢复对话框内下一步',()=>localUndo(true));
const formButtons=new Map(),alignButtons=new Map();
const symbolsData=[['μ','微'],['°C','摄氏度'],['α','阿尔法'],['β','贝塔'],['γ','伽马'],['Δ','变化量'],['ν','频率 ν'],['→','箭头'],['↔','双向'],['±','加减'],['×','乘号'],['≤','不大于'],['≥','不小于'],['−','减号'],['·','中点'],['*','星号'],['℃','摄氏符号'],['Å','埃']];
for(const [k,name] of [['bold','加粗'],['italic','斜体'],['sub','下标'],['super','上标'],['reset','正常基线']]){
 const c=b('ap14-run-'+k,name,'所选文字'+name,()=>format(k));c.onpointerdown=e=>e.preventDefault();formButtons.set(k,c);rangeTools.append(c);
}
for(const [k,name] of Object.entries(alignNames)){
 const c=b('ap14-text-align-'+k,name,'多行文字'+name,()=>align(k));alignButtons.set(k,c);alignTools.append(c);
}
alignTools.append(undo,redo);
symbols.append(el('span','ap14-symbol-label','插入科研符号：'));for(const [s,t] of symbolsData){
 const c=b(null,s,'插入 '+s+' '+t,()=>insertSymbol(s));c.dataset.symbol=s;c.onpointerdown=e=>e.preventDefault();symbols.append(c)
}
options.append(rangeTools,alignTools,symbols);dialog.append(heading,tip,rowPicker,inputLabel,options,previews,note,footer);document.body.append(dialog);
let job=null, pendingPreview=0, hints=null;
const active=()=>job?.kind==='rich'?job.buf:job?.parts[job.index]?.buffer;
const focus=(s,t=s)=>{area.focus({preventScroll:true});if(s!==undefined)area.setSelectionRange(s,t)};
const snapBuf=(buf)=>({value:buf.value,marks:buf.marks.slice(),rows:buf.rows.slice(),reflow:buf.reflow});
function changed(buf){return buf.value!==buf.initial||buf.marks.some((a,i)=>a!==buf.initialMarks[i])}
function restoreBuf(buf,x){buf.value=x.value;buf.marks=x.marks.slice();buf.rows=x.rows.slice();buf.reflow=x.reflow}
function localState(){
 return {mode:job.mode,idx:job.index,select:[area.selectionStart,area.selectionEnd],model:snapBuf(active())};
}
function remember(){
 if(!active())return;job.past.push(localState());if(job.past.length>30)job.past.shift();job.future=[];
}
function localUndo(fwd){
 if(!job)return;
 const src=fwd?job.future:job.past,dst=fwd?job.past:job.future;if(!src.length)return;
 const delta=src.pop(),focusState=localState();
 const buf=job.kind==='rich'?job.buf:job.parts[delta.idx].buffer;
 dst.push({...focusState,idx:delta.idx,model:snapBuf(buf)});
 job.index=delta.idx;job.mode=delta.mode;restoreBuf(buf,delta.model);setPart();focus(...delta.select);schedulePreview();
}
function schedulePreview(){
 if(!job||pendingPreview)return;
 pendingPreview=requestAnimationFrame(()=>{pendingPreview=0;if(!job||!dialog.open)return;updatePreview()});
}
const fontProps=('font-family font-size font-style font-weight font-stretch font-variant text-anchor text-decoration text-decoration-line fill fill-opacity stroke stroke-opacity stroke-width direction writing-mode dominant-baseline alignment-baseline baseline-shift letter-spacing word-spacing color opacity paint-order').split(' ');
function makePreview(n){
 const c=n.cloneNode(true);
 // Keep appearance inherited by the source label, without the source position/transform,
 // references, CSS classes or duplicate IDs in the live application document.
 for(const k of fontProps){
  const val=getComputedStyle(n).getPropertyValue(k);
  if(val&&!/url\s*\(/i.test(val))c.style.setProperty(k,val);
 }
 c.removeAttribute('transform');
 const pairs=job.kind==='fixed'?job.parts.map(p=>[matchPath(c,p.path),p]):null;
 if(job.kind==='rich')renderRich(c,job.buf,job.mode);
 else writeFixed(pairs.filter(x=>x[0]),job);
 for(const x of [c,...c.querySelectorAll('*')]){
  x.removeAttribute('id');x.removeAttribute('class');x.removeAttribute('data-sketch-select');x.removeAttribute('clip-path');x.removeAttribute('mask');x.removeAttribute('filter');
  for(const k of ['fill','stroke'])if(/url\s*\(/i.test(property(x,k)))write(x,k,k==='fill'?'#243a30':'none');
 }
 return c;
}
function updatePreview(){
 undo.disabled=!job.past.length;redo.disabled=!job.future.length;
 const mode=job.mode||anchorCode(getComputedStyle(job.n).textAnchor);
 for(const [k,b] of alignButtons){b.disabled=job.kind!=='rich';b.setAttribute('aria-pressed',String(k===mode))}
 const c=makePreview(job.n);pv.replaceChildren(c);
 try{const z=c.getBBox(),m=Math.max(2,z.height*.09,z.width*.018);
  if([z.x,z.y,z.width,z.height,m].every(Number.isFinite))pv.setAttribute('viewBox',[z.x-m,z.y-m,Math.max(1,z.width)+2*m,Math.max(1,z.height)+2*m].join(' '));
 }catch{pv.setAttribute('viewBox','0 0 100 50')}
}
function setPart(){
 const buf=active();area.value=buf.value;picker.value=String(job.index);rowPicker.hidden=job.kind==='rich';
 inputLabel.firstChild.data=job.kind==='rich'?'文字内容（可换行）':'片段内容（位置与原有样式保留）';
 note.textContent='';
}
function edit(n,hit){
 n=textPick(n);if(!refsToText(n)||dialog.open||document.querySelector('dialog[open]'))return false;
 const test=detectRich(n),fixed=test?null:fixedEntries(n);
 if(fixed&&(!fixed.length||fixed.length>400)){say('原图包含太多独立字形，暂只能选取单一片段或使用原位编辑。');return false}
 const buf=test?getBuffer(test):null;
 const raw=buf?[buf]:fixed.map(p=>p.buffer);
 if(raw.some(b=>b.value.length>30000)||raw.reduce((s,b)=>s+b.value.length,0)>80000){say('文字太长，请拆成较短的标签再编辑。');return false}
 for(const b of raw){b.initial=b.value;b.initialMarks=b.marks.slice();}
 const idx=fixed?.findIndex(p=>hit?.contains?.(p.src))??-1;
 job={kind:buf?'rich':'fixed',n,doc:root,original:n.outerHTML,buf,parts:fixed,past:[],future:[],mode:null,index:Math.max(0,idx)};
 tip.textContent=buf?'直接换行。划选局部文字后点样式键，不必输入下划线或公式代码。':'这是带逐字坐标、嵌套或引用的导入文字。可按片段编辑和混排；不会自动重排原图。';
 picker.replaceChildren();
 if(fixed)fixed.forEach((p,k)=>{const o=el('option','',(k+1)+' · '+(visibleWords(p.seed)||'空格'));o.value=String(k);picker.append(o)});
 setPart();dialog.showModal();schedulePreview();focus(0,area.value.length);return true;
}
picker.onchange=()=>{if(!job)return;job.index=Number(picker.value);setPart();focus(0,area.value.length);schedulePreview()};
let segmenter=null;try{segmenter=new Intl.Segmenter(undefined,{granularity:'grapheme'})}catch{}
function graphemeRange(s,i,j){
 if(segmenter&&j>i)for(const g of segmenter.segment(s)){const a=g.index,z=a+g.segment.length;if(a<i&&i<z)i=a;if(a<j&&j<z)j=z;if(a>=j)break}
 else{if(i>0&&/[\uDC00-\uDFFF]/.test(s[i]||''))i--;if(j>0&&/[\uDC00-\uDFFF]/.test(s[j]||''))j++}
 return [i,j];
}
function format(k){
 if(!job)return;
 const a=active(),[s,t]=graphemeRange(a.value,area.selectionStart,area.selectionEnd);
 if(s===t||!a.value.slice(s,t).replace(/[\n\r]/g,'')){note.textContent='请先在文字框中划选要排版的字，再点上下标、斜体或加粗。';focus(s,t);return}
 const from=job.kind==='fixed'?job.parts[job.index].src.parentElement:job.n;
 remember();try{mapStyle(a,k,s,t,from);note.textContent='已更新选中片段，点“应用排版”才写入画布。';}
 catch(e){const old=job.past.pop();restoreBuf(a,old.model);note.textContent=e.message}
 focus(s,t);schedulePreview();
}
function align(k){
 if(!job||job.kind!=='rich'||job.mode===k)return;
 remember();job.mode=k;note.textContent='多行会沿同一条'+(k==='middle'?'中心线':k==='end'?'右边线':'左边线')+'对齐。';schedulePreview();
}
function insertSymbol(s){
 if(!job)return;
 const a=active(),[i,j]=graphemeRange(a.value,area.selectionStart,area.selectionEnd);
 if(a.value.length+s.length-j+i>area.maxLength){note.textContent='文字已达到长度上限。';return}
 remember();updateBuffer(a,a.value.slice(0,i)+s+a.value.slice(j),i,j);area.value=a.value;focus(i+s.length);schedulePreview();
}
area.addEventListener('beforeinput',e=>{hints=[area.selectionStart,area.selectionEnd,e.inputType];if(job?.kind==='fixed'&&e.inputType==='insertLineBreak'){e.preventDefault();note.textContent='此片段有固定坐标，不能新增换行。'}});
area.addEventListener('input',()=>{
 if(!job||!active())return;
 const a=active(),hint=hints;hints=null;let v=cleanText(area.value);
 if(job.kind==='fixed')v=v.replace(/\n/g,' ');
 if(a.value===v){if(area.value!==v)area.value=v;return}
 remember();
 const allowHint=hint&&/^insert/.test(hint[2]);
 updateBuffer(a,v,allowHint?hint[0]:null,allowHint?hint[1]:null);
 if(area.value!==v)area.value=v;
 if(job.kind==='rich')a.reflow=a.value.split('\n').length!==a.originRows.length;
 schedulePreview();
});
dialog.addEventListener('keydown',e=>{
 if(e.isComposing||e.keyCode===229)return;
 if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();applyEdit();}
 else if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){e.preventDefault();e.stopImmediatePropagation();localUndo(e.shiftKey||e.key.toLowerCase()==='y');}
});
dialog.addEventListener('close',()=>{job=null;hints=null;pv.replaceChildren();if(pendingPreview){cancelAnimationFrame(pendingPreview);pendingPreview=0;}});
function applyEdit(){
 if(!job)return;
 const j=job,n=j.n;
 if(!valid(n)||root!==j.doc||n.outerHTML!==j.original){note.textContent='图稿在编辑期间已变化，请关闭后重开；未覆盖其他编辑。';return}
 const changedText=j.kind==='rich'?changed(j.buf):j.parts.some(x=>changed(x.buffer));
 if(!changedText&&!j.mode){dialog.close();return}
 const clone=n.cloneNode(true),before=current();let fixed=null;
 if(j.kind==='rich')renderRich(clone,j.buf,j.mode);
 else{
  fixed=j.parts.filter(p=>changed(p.buffer));
  if(fixed.some(p=>!matchPath(clone,p.path)||!charNode(matchPath(clone,p.path)))){note.textContent='原文字结构已变化，未改图稿。';return;}
  writeFixed(fixed.map(p=>[matchPath(clone,p.path),p]),j);
 }
 const newLen=before.length+xml.serializeToString(clone).length-xml.serializeToString(n).length;
 const newCount=root.querySelectorAll('*').length+clone.querySelectorAll('*').length-n.querySelectorAll('*').length+1;
 if(newLen>svgLimit||newCount>globalThis.sketchNodeLimit){note.textContent='这样排版会超过可保存的图层或字节上限，请减少片段。';return;}
 if(j.kind==='rich')renderRich(n,j.buf,j.mode);
 else writeFixed(fixed.map(p=>[p.src,p]),j);
 dialog.close();select(n);snap(before);refresh();say('已应用科学文字排版，可一步撤销。');
}
// Apply one parsed shorthand edit to the open rich-text draft, not to the SVG.
// The existing Apply/Cancel, preview, preservation and one-step history remain authoritative.
function applyShorthand(model,start,end){
 const buf=active();if(!job||!buf||!dialog.open||start<0||end>buf.value.length||start>end||model.source.length!==model.text.length)return false;
 remember();const prev=buf.value,marks=buf.marks.slice(),next=prev.slice(0,start)+model.text+prev.slice(end);
 adjustRows(buf,start,prev,model.text,end-start);
 buf.value=next;buf.marks=marks.slice(0,start).concat(model.source.map((ix,j)=>model.text[j]==='\n'?0:marks[start+ix]||0),marks.slice(end));
 const from=job.kind==='fixed'?job.parts[job.index].src.parentElement:job.n;
 for(const span of model.spans)mapStyle(buf,span.kind,start+span.start,start+span.end,from);
 if(job.kind==='rich')buf.reflow=next.split('\n').length!==buf.originRows.length;
 area.value=next;focus(start,start+model.text.length);note.textContent='公式已转换；点“应用排版”才写入画布。';schedulePreview();return true;
}

globalThis.sketchAppearanceText=Object.freeze({applyShorthand,edit,create,isManaged,reposition,plain:richValue,realign:wholeAlign});
if(selected)fields();
})();
