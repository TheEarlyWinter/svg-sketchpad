/* Scientific labels: conversion is explicitly lossy and opt-in. Diagnostics
   and previews live outside the SVG; neither is part of export or undo. */
;(()=>{
  'use strict';
  const q=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e};
  const s=tag=>document.createElementNS(NS,tag);
  const btn=(id,text,fn)=>{const b=q('button','',text);b.type='button';if(id)b.id=id;if(fn)b.onclick=fn;return b};
  const container=document.querySelector('.inspector'), stage=$('stage');
  if(!container||!stage)return;
  const SPACE='http://www.w3.org/XML/1998/namespace', inDefs='defs,clipPath,mask,marker,pattern,symbol,filter';
  const isTspan=e=>e?.localName==='tspan', isText=e=>e?.localName==='text';
  const asText=e=>isText(e)?e:isTspan(e)?e.closest('text'):null;
  const numeric=(...v)=>v.every(Number.isFinite);
  const props='font-family font-size font-style font-weight font-stretch font-variant fill fill-opacity stroke stroke-width stroke-opacity color text-anchor dominant-baseline alignment-baseline baseline-shift letter-spacing word-spacing text-decoration direction'.split(' ');
  const previewProps=props.concat('opacity','stroke-linecap','stroke-linejoin','paint-order','white-space');
  function visible(n){for(let p=n;p&&p!==root.parentNode;p=p.parentElement){const c=getComputedStyle(p);if(c.display==='none'||c.opacity==='0')return false}
    return getComputedStyle(n).visibility==='visible'}
  function logicalRuns(text){
    const runs=[];
    const walk=n=>{for(const c of n.childNodes){
      if(c.nodeType===3||c.nodeType===4){
        // Ignore indentation *between child elements*, never a deliberate one-space tspan.
        const t=c.textContent;if(!t)continue;
        const space=n.closest('[xml\\:space]')?.getAttributeNS(SPACE,'space');
        if(space!=='preserve'&&n.children.length&&/^[\t\n\r ]*[\n\r][\t\n\r ]*$/.test(t))continue;
        runs.push({n,t});
      }else if(c.nodeType===1&&isTspan(c))walk(c);
    }};
    walk(text);
    const src=runs.map(r=>r.t).join('');
    // Matplotlib mathtext may emit glyphs grouped by font, not reading order.
    // Sort only unambiguous near-single-line LTR character runs; refuse to guess
    // across rows, colliding coordinates, vertical or right-to-left layouts.
    const mpl=/^text_\d+$/.test(text.closest('g[id^="text_"]')?.id||'');
    if(mpl&&runs.length>1&&getComputedStyle(text).direction==='ltr'&&getComputedStyle(text).writingMode==='horizontal-tb'
       &&runs.every(r=>isTspan(r.n)&&r.n.parentElement===text&&Array.from(r.t).length===1&&!r.n.hasAttribute('transform')&&
         r.n.x.baseVal.numberOfItems===1&&r.n.y.baseVal.numberOfItems===1)){
      const a=runs.map(r=>({...r,x:r.n.x.baseVal.getItem(0).value,y:r.n.y.baseVal.getItem(0).value,size:parseFloat(getComputedStyle(r.n).fontSize)}));
      const ys=a.map(r=>r.y), largest=Math.max(...a.map(r=>r.size));a.sort((l,r)=>l.x-r.x);
      if(a.every((r,i)=>numeric(r.x,r.y,r.size)&&(!i||r.x-a[i-1].x>Math.max(.001,largest*.015)))&&Math.max(...ys)-Math.min(...ys)<=largest*.7){
        const arranged=a.map(r=>r.t).join('');return {text:arranged,first:a[0].n,reordered:arranged!==src};
      }
    }
    return {text:src,first:runs[0]?.n||text,reordered:false};
  }
  const axes=['x','y','dx','dy','rotate'];
  function firstToken(n,k){
    const v=n.getAttribute(k)?.trim();if(!v)return null;
    return v.split(/[\s,]+/,1)[0]||null;
  }
  function planFor(n,run){
    const chain=[];for(let p=run.first;p&&p!==n;p=p.parentElement)chain.unshift(p);
    const attrs=new Map(),style=new Map(),space=run.first.closest('[xml\\:space]')?.getAttributeNS(SPACE,'space');
    for(const p of [n,...chain])for(const k of axes){const v=firstToken(p,k);if(v!==null)attrs.set(k,v)}
    for(const p of chain)for(const k of props){
      if(!p.style.getPropertyValue(k)&&!p.hasAttribute(k))continue;
      let v=p.style.getPropertyValue(k)||p.getAttribute(k);
      // Preserve *effective* type size of nested relative styles after flattening.
      if(k==='font-size')v=getComputedStyle(run.first).fontSize||v;
      if(v)style.set(k,v);
    }
    if(chain.some(p=>p.hasAttribute('opacity')||p.style.getPropertyValue('opacity'))){
      const a=[n,...chain].reduce((v,p)=>v*Number(getComputedStyle(p).opacity),1);
      if(Number.isFinite(a))style.set('opacity',String(a));
    }
    return {attrs,style,space};
  }
  function applyPlain(n,plan,value){
    const meta=Array.from(n.children).filter(c=>c.localName==='title'||c.localName==='desc');
    n.replaceChildren(...meta,document.createTextNode(value));
    for(const k of axes){if(plan.attrs.has(k))n.setAttribute(k,plan.attrs.get(k));else n.removeAttribute(k)}
    for(const [k,v] of plan.style){n.style.setProperty(k,v)}
    n.removeAttribute('textLength');n.removeAttribute('lengthAdjust');
    if(plan.space==='preserve')n.setAttributeNS(SPACE,'xml:space','preserve');
  }
  function referencedChild(n){
    const ids=new Set(Array.from(n.querySelectorAll('tspan[id]'),x=>x.id).filter(Boolean));if(!ids.size)return false;
    for(const el of [root,...root.querySelectorAll('*')]){
      if(el!==n&&n.contains(el))continue;
      for(const a of el.attributes){
        const val=a.value.trim();
        if(a.localName==='href'&&val[0]==='#'&&ids.has(val.slice(1)))return true;
        for(const m of val.matchAll(/url\(\s*["']?#([^\s"')]+)["']?\s*\)/gi))if(ids.has(m[1]))return true;
        if((a.localName==='aria-labelledby'||a.localName==='aria-describedby')&&val.split(/\s+/).some(id=>ids.has(id)))return true;
      }
    }
    return false;
  }
  function previewGlyphs(n,deep=true){
    const copy=n.cloneNode(deep), cs=getComputedStyle(n);
    for(const k of previewProps){const v=cs.getPropertyValue(k);if(v&&!/url\(/i.test(v))copy.style.setProperty(k,v)}
    copy.removeAttribute('transform');delete copy.dataset.sketchSelect;
    for(const el of [copy,...copy.querySelectorAll('*')]){
      el.removeAttribute('id');el.removeAttribute('class');el.removeAttribute('clip-path');el.removeAttribute('mask');el.removeAttribute('filter');
      for(const k of ['fill','stroke'])if(/url\(/i.test(el.style.getPropertyValue(k)||el.getAttribute(k)||'')){
        el.style.setProperty(k,k==='fill'?'#29362e':'none');
      }
    }
    return copy;
  }
  const d=q('dialog','text-dialog');d.id='text-merge-dialog';d.setAttribute('aria-labelledby','text-merge-title');
  const title=q('h2','','转成一段可编辑文字');title.id='text-merge-title';
  const expl=q('p','text-tools-note','只处理选中的文字，分数线等独立图形不动。上下标、逐字位置和混合样式不会保留；请对照预览，复杂公式可以取消。');
  const views=q('div','text-merge-views');
  function pane(name){const fig=q('figure'),cap=q('figcaption','',name),svg=s('svg');svg.setAttribute('role','img');svg.setAttribute('aria-label',name);fig.append(cap,svg);views.append(fig);return svg}
  const oldP=pane('原排版'),newP=pane('普通文字预览');
  const tlab=q('label','','合并后的文字（可先校正顺序）'),tbox=q('textarea');tbox.id='text-merge-value';tbox.rows=2;tlab.append(tbox);
  const prompt=q('p','text-tools-note');prompt.id='text-merge-note';
  const error=q('p','text-tools-error');error.id='text-merge-error';error.setAttribute('role','alert');
  const footer=q('footer'),cancel=btn('text-merge-cancel','保留原排版',()=>d.close()),confirm=btn('text-merge-confirm','确认转成普通文字');
  confirm.className='primary';footer.append(cancel,confirm);d.append(title,expl,views,tlab,prompt,error,footer);document.body.append(d);
  let job=null;
  function drawPreviews(){
    if(!job)return;
    if(!job.old){job.old=previewGlyphs(job.n);oldP.replaceChildren(job.old)}
    const out=previewGlyphs(job.n,false);applyPlain(out,job.plan,tbox.value);newP.replaceChildren(out);
    const boxes=[job.old,out].map(el=>el.getBBox()).filter(b=>numeric(b.x,b.y,b.width,b.height)&&(b.width>0||b.height>0));
    if(!boxes.length){oldP.setAttribute('viewBox','0 0 10 10');newP.setAttribute('viewBox','0 0 10 10');return}
    const l=Math.min(...boxes.map(b=>b.x)),r=Math.max(...boxes.map(b=>b.x+b.width)),t=Math.min(...boxes.map(b=>b.y)),b=Math.max(...boxes.map(b=>b.y+b.height));
    const pad=Math.max(1,(b-t)*.2,(r-l)*.015),vb=[l-pad,t-pad,Math.max(1,r-l)+pad*2,Math.max(1,b-t)+2*pad].join(' ');
    oldP.setAttribute('viewBox',vb);newP.setAttribute('viewBox',vb);
  }
  function openMerge(n){
    if(selected!==n||!root.contains(n))return;
    if(referencedChild(n)){notify('其他元素正在引用文字片段，已保留原排版。');return}
    if(Array.from(n.querySelectorAll('*')).some(c=>!['tspan','title','desc'].includes(c.localName))){notify('这段文字含有其他对象，不能安全合并。');return}
    const run=logicalRuns(n);job={n,doc:root,before:current(),plan:planFor(n,run),old:null};
    tbox.maxLength=Math.max(65536,run.text.length);tbox.value=run.text;error.textContent='';
    prompt.textContent=(run.reordered?'已按横向字形坐标整理初稿，请校对。':'初稿取自 SVG 中的文字片段，复杂公式请校对顺序。')+' 应用后可一步撤销。';
    d.showModal();drawPreviews();cancel.focus();
  }
  tbox.oninput=drawPreviews;
  confirm.onclick=()=>{
    if(!job||root!==job.doc||selected!==job.n||!root.contains(job.n)||job.before!==current()){error.textContent='图稿或选区已改变，请取消后重新预览。';return}
    if(!/^[\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]*$/u.test(tbox.value)){error.textContent='请去掉不能写入 SVG 的字符。';return}
    const {n,before,plan}=job;applyPlain(n,plan,tbox.value);d.close();snap(before);select(n);
    notify('已转成一段可编辑文字，原排版可一步撤销。');
  };
  d.addEventListener('close',()=>{job=null;oldP.replaceChildren();newP.replaceChildren();tbox.value=''});
  function addFields(n,host){
    if(isText(n)&&n.querySelector('tspan')){
      const box=q('div','text-tools-action');box.append(q('small','','分段文字 · 默认保留原始字形位置'),btn('text-merge-open','预览并合并为整段',()=>openMerge(n)));host.append(box);
    }else if(isTspan(n)&&asText(n)){
      host.append(btn('text-pick-whole','选中整段文字',()=>select(asText(n))));
    }
  }

  // SVG groups grow to contain their children; they are never a width constraint.
  // Compare against the actual card rect in its own space, or an SVG viewBox.
  const reportHost=q('div','text-audit');reportHost.id='text-audit';
  const auditButton=btn('text-audit-check','检查文字溢出'),list=q('div','text-audit-list'),summary=q('p','text-audit-summary'),note=q('p','text-tools-current');
  note.id='text-overflow-note';note.setAttribute('role','status');summary.setAttribute('role','status');summary.id='text-audit-summary';list.id='text-audit-list';
  const auditClose=btn('text-audit-close','收起检查',()=>{auditMode=false;list.replaceChildren();summary.textContent='';auditClose.hidden=true;schedule()});auditClose.hidden=true;
  const controls=q('div','text-audit-controls');controls.append(auditButton,auditClose);reportHost.append(controls,note,summary,list);$('beginnerTools').after(reportHost);
  const edge=q('div','text-overflow-mark');edge.hidden=true;edge.setAttribute('aria-hidden','true');document.body.append(edge);
  let auditMode=false, needsScan=false, frame=0, lastRoot=null;
  function firstPos(n,k){const list=n[k]?.baseVal;return list?.numberOfItems?list.getItem(0).value:null}
  function anchor(n){let x=firstPos(n,'x'),y=firstPos(n,'y');const f=n.querySelector('tspan');
    if(f){x=firstPos(f,'x')??x;y=firstPos(f,'y')??y}
    if(x===null||y===null){try{const p=n.getStartPositionOfChar(0);x??=p.x;y??=p.y}catch{x??=0;y??=0}}
    return new DOMPoint(x,y);
  }
  const relative=(n,ref)=>{const a=n.getScreenCTM(),b=ref.getScreenCTM();if(!a||!b)return null;const m=b.inverse().multiply(a);return numeric(m.a,m.b,m.c,m.d,m.e,m.f)?m:null};
  function inside(x,y,b,pad=0){return x>=b.x-pad&&x<=b.x+b.width+pad&&y>=b.y-pad&&y<=b.y+b.height+pad}
  function spaces(n,cache){
    const result=[];const group=n.parentElement;
    if(group?.localName==='g'){
      let likely=cache?.get(group);
      if(!likely){likely=Array.from(group.children).filter(el=>el.localName==='rect'&&visible(el)&&!el.closest(inDefs));
        if(likely.length>32)likely=[]; // dense bar charts are not collections of card boxes
        cache?.set(group,likely);
      }
      const pos=anchor(n),matches=[];
      for(const el of likely){const m=relative(n,el);if(!m)continue;const a=pos.matrixTransform(m),box=el.getBBox();
        if(box.width>0&&box.height>0&&inside(a.x,a.y,box,.25))matches.push({box,m,type:'卡片'});
      }
      if(matches.length===1)result.push(matches[0]);
    }
    for(let svg=n.ownerSVGElement;svg;svg=svg.ownerSVGElement){
      const vb=svg.viewBox?.baseVal, has=vb&&vb.width>0&&vb.height>0;
      const box=has?vb:{x:0,y:0,width:svg.width?.baseVal.value,height:svg.height?.baseVal.value};
      if(box.width>0&&box.height>0){const m=relative(n,svg);if(m)result.push({box,m,type:svg===root?'画布':'子画布'})}
      if(svg===root)break;
    }
    return result;
  }
  function diagnose(n,cache){
    if(!n||!n.isConnected||n.closest(inDefs)||!visible(n))return '';
    try{
      const b=n.getBBox();if(!(b.width>0&&b.height>0))return '';
      const checks=spaces(n,cache);
      for(const {box,m,type} of checks){
        for(const [x,y] of [[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]]){
          const p=new DOMPoint(x,y).matrixTransform(m);if(!inside(p.x,p.y,box,.35))return type;
        }
      }
    }catch{/* unmeasurable, non-rendered or singular transform: no guessed bound */}
    return '';
  }
  function summarize(){
    const alerts=[],cache=new WeakMap();for(const n of root.querySelectorAll('text')){const type=diagnose(n,cache);if(type)alerts.push({n,type})}
    list.replaceChildren();const cap=30;
    summary.textContent=alerts.length?'发现 '+alerts.length+' 处文字可能超出边界。'+(alerts.length>cap?'列出前 '+cap+' 处。':'点标签可定位。'):'未发现文字超出可识别的卡片或画布。';
    for(const {n,type} of alerts.slice(0,cap)){
      const text=logicalRuns(n).text.trim().slice(0,25)||label(n),b=btn('','超出'+type+'：'+text,()=>{if(root.contains(n))select(n)});
      list.append(b);
    }
  }
  function schedule(all=false){if(all)needsScan=true;if(!frame)frame=requestAnimationFrame(()=>{
    frame=0;if(!root)return;
    if(root!==lastRoot){edge.hidden=true;if(auditMode)needsScan=true;lastRoot=root}
    if(auditMode&&needsScan)summarize();needsScan=false;
    const n=asText(selected),type=diagnose(n);note.textContent=type?'文字可能超出'+type+'边界。可缩小字号、缩短文字或移动图层。':'';edge.hidden=true;
    if(!type||!n)return;
    const b=n.getBoundingClientRect(),clip=stage.getBoundingClientRect();
    const l=Math.max(b.left-2,clip.left),r=Math.min(b.right+2,clip.right),t=Math.max(b.top-2,clip.top),bt=Math.min(b.bottom+2,clip.bottom);
    if(r>l&&bt>t){Object.assign(edge.style,{left:l+'px',top:t+'px',width:(r-l)+'px',height:(bt-t)+'px'});edge.hidden=false}
  })}
  auditButton.onclick=()=>{auditMode=true;auditClose.hidden=false;schedule(true)};
  new MutationObserver(()=>schedule(true)).observe(stage,{childList:true});
  if('ResizeObserver' in window)new ResizeObserver(()=>schedule(true)).observe(stage);
  window.addEventListener('resize',()=>schedule(true));window.addEventListener('scroll',()=>schedule(),true);
  document.fonts?.ready.then(()=>schedule(true));
  globalThis.sketchTextTools={fields:addFields,selection:()=>schedule(),changed:()=>schedule(true)};
  schedule();
})();
