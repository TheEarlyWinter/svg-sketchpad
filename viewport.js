/* Offline camera, screen-space alignment guides and a non-destructive text editor.
   Only the actual shapes/labels participate in the SVG/undo snapshot; never the camera. */
;(()=>{
  'use strict';
  const stage=document.getElementById('stage'),caption=document.querySelector('#board .caption');
  if(!stage||!caption)return;
  const h=(tag,txt,cl)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cl)n.className=cl;return n};
  const btn=(id,txt,title,fn)=>{const b=h('button',txt);b.type='button';b.id=id;b.title=title;b.setAttribute('aria-label',title);b.onclick=fn;return b};
  const stop=e=>{e.preventDefault();e.stopImmediatePropagation()};
  const formTarget=n=>!!n?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])');
  const modal=()=>!!document.querySelector('dialog[open]');
  const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
  const tools=h('div',null,'vp-tools');tools.id='viewport-tools';tools.setAttribute('role','group');tools.setAttribute('aria-label','画布视图');
  const change=(z,ax,ay)=>{
    if(!root?.isConnected||!Number.isFinite(z))return;
    const r=root.getBoundingClientRect(),rr=stage.getBoundingClientRect(),next=clamp(z,.1,12);
    if(ax==null)ax=rr.left+rr.width/2;if(ay==null)ay=rr.top+rr.height/2;
    tx+=(ax-r.left)*(1-next/scale);ty+=(ay-r.top)*(1-next/scale);scale=next;paint();
  };
  let tx=0,ty=0,scale=1,heldSpace=false,panTool=false,pan=null,guiding=false,editor=null;
  const out=btn('vp-out','−','缩小（Ctrl + -）',()=>change(scale/1.25));
  const level=h('output','100%','vp-level');level.id='vp-level';level.setAttribute('aria-label','相对于适配视图的缩放');
  const plus=btn('vp-in','+','放大（Ctrl + +）',()=>change(scale*1.25));
  function fit(){scale=1;tx=0;ty=0;stage.scrollTop=stage.scrollLeft=0;paint();}
  globalThis.sketchViewportFit=fit;
  const fitButton=btn('vp-fit','适配画布','适配画布（Ctrl + 0）',fit);
  const hand=btn('vp-pan','平移','手形平移：拖动视图，不移动对象。也可按住空格拖动或按住鼠标中键。',()=>{panTool=!panTool;syncMode()});
  const magnet=btn('vp-guides','对齐吸附：关','拖动时贴齐其他形状的边缘或中心；按住 Alt 暂停吸附。',()=>{guiding=!guiding;syncMode();hideGuides()});
  function syncMode(){
    hand.setAttribute('aria-pressed',String(panTool));magnet.setAttribute('aria-pressed',String(guiding));
    magnet.textContent='对齐吸附：'+(guiding?'开':'关');
    stage.classList.toggle('vp-ready-pan',panTool||heldSpace);stage.classList.toggle('vp-panning',!!pan);
  }
  tools.append(out,level,plus,fitButton,hand,magnet);caption.append(tools);
  // Pointer users return to the drawing after a view button; keyboard users
  // retain normal toolbar focus so Space still activates their focused button.
  tools.addEventListener('click',e=>{if(e.detail>0)stage.focus({preventScroll:true})});
  const guides=h('div',null,'vp-guides-overlay');guides.setAttribute('aria-hidden','true');
  const guideX=h('i',null,'vp-guide-x'),guideY=h('i',null,'vp-guide-y');
  guides.append(guideX,guideY);document.body.append(guides);
  function hideGuides(){guides.hidden=guideX.hidden=guideY.hidden=true;}
  function paint(){
    stage.style.setProperty('--vp-scale',String(scale));
    stage.style.setProperty('--vp-tx',tx+'px');stage.style.setProperty('--vp-ty',ty+'px');
    level.value=Math.round(scale*100)+'%';out.disabled=scale<=.1;plus.disabled=scale>=12;
    hideGuides();globalThis.sketchLayoutSync?.();positionEditor();
    window.dispatchEvent(new Event('sketch-viewport-change'));
  }
  function stopPan(){if(pan){const id=pan.id;pan=null;try{if(stage.hasPointerCapture(id))stage.releasePointerCapture(id)}catch{}syncMode()}}
  const onStage=e=>e.target===stage||stage.contains(e.target);
  stage.addEventListener('wheel',e=>{
    if(modal()||pan||editor||drag||e.deltaY===0)return;
    e.preventDefault();
    // Dialogs normally return focus to their opener. After wheel interaction the
    // canvas owns keyboard gestures; Space must not click that off-canvas button.
    stage.focus({preventScroll:true});
    const d=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?stage.clientHeight:1);
    change(scale*Math.exp(-clamp(d,-400,400)*.0025),e.clientX,e.clientY);
  },{passive:false});
  window.addEventListener('keydown',e=>{
    if(modal()||formTarget(e.target)||editor)return;
    if((e.ctrlKey||e.metaKey)&&!e.altKey){
      if(['+','=','-','_','0'].includes(e.key)){stop(e);if(e.key==='0')fit();else change(scale*((e.key==='-'||e.key==='_')?.8:1.25));}return;
    }
    if((e.code==='Space'||e.key===' ')&&!e.altKey&&!e.shiftKey&&!e.target?.closest?.('button,a[href]')){e.preventDefault();heldSpace=true;syncMode();}
  },true);
  window.addEventListener('keyup',e=>{if(e.code==='Space'||e.key===' '){heldSpace=false;syncMode()}},true);
  window.addEventListener('blur',()=>{heldSpace=false;stopPan();syncMode();hideGuides()});
  // Intercept at window capture, ahead of drawing/selection/connector listeners on stage.
  window.addEventListener('pointerdown',e=>{
    if(editor&&!editor.panel.contains(e.target))closeEditor(false);
    if(onStage(e)&&!modal())stage.focus({preventScroll:true});
    if(modal()||!onStage(e)||e.isPrimary===false||pan||!(e.button===1||(e.button===0&&(heldSpace||panTool))))return;
    if(editor)closeEditor(false);
    stop(e);pan={id:e.pointerId,x:e.clientX,y:e.clientY,tx,ty};stage.focus({preventScroll:true});
    try{stage.setPointerCapture(e.pointerId)}catch{}syncMode();
  },true);
  window.addEventListener('pointermove',e=>{if(!pan||pan.id!==e.pointerId)return;stop(e);tx=pan.tx+e.clientX-pan.x;ty=pan.ty+e.clientY-pan.y;paint()},true);
  for(const t of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(t,e=>{
    if(pan&&pan.id===e.pointerId){stop(e);stopPan()}queueMicrotask(hideGuides);
  },true);
  window.addEventListener('resize',()=>{hideGuides();globalThis.sketchLayoutSync?.();positionEditor();window.dispatchEvent(new Event('sketch-viewport-change'))});
  window.addEventListener('scroll',()=>{hideGuides();positionEditor()},true);

  const geom='g,path,rect,circle,ellipse,line,polyline,polygon,text,use,image';
  const invisibleParents='defs,clipPath,mask,pattern,marker,symbol,filter';
  const box=n=>{const r=n.getBoundingClientRect();return Number.isFinite(r.left+r.top+r.right+r.bottom)&&(r.width>.01||r.height>.01)?[r.left,r.top,r.right,r.bottom]:null};
  function gather(nodes) {
    const rects=nodes.map(box).filter(Boolean);
    if(!rects.length)return null;
    const start=[Math.min(...rects.map(r=>r[0])),Math.min(...rects.map(r=>r[1])),Math.max(...rects.map(r=>r[2])),Math.max(...rects.map(r=>r[3]))];
    const zone=stage.getBoundingClientRect(),candidates=[],seen=new Set();
    const skip=n=>n.closest(invisibleParents)||nodes.some(a=>a.contains(n)||n.contains(a))||globalThis.sketchObjectPickBlocked?.(n);
    function add(n){
      if(seen.has(n)||!n.matches(geom)||skip(n))return;seen.add(n);
      if(getComputedStyle(n).visibility==='hidden')return;
      const r=box(n);if(r&&r[2]>=zone.left&&r[3]>=zone.top&&r[0]<=zone.right&&r[1]<=zone.bottom)candidates.push(r);
    }
    // Prefer siblings and avoid measuring unbounded numbers of paths in imported science plots.
    const parents=[...new Set(nodes.map(n=>n.parentElement))];let visited=0;
    for(const p of parents){for(const n of p.children){if(++visited>700)break;add(n)}if(visited>700)break;}
    const walk=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT);
    for(let n=walk.nextNode(),i=0;n&&i<1000&&candidates.length<420;n=walk.nextNode(),i++)add(n);
    const paper=box(root);if(paper)candidates.push(paper);
    return {start,candidates};
  }
  function bestAxis(snapshot,axis,delta){
    const limits=(r,i)=>[r[i],(r[i]+r[i+2])/2,r[i+2]],src=limits(snapshot.start,axis);
    let best=null;
    for(const r of snapshot.candidates){const target=limits(r,axis);
      for(let a=0;a<3;a++)for(let b=0;b<3;b++){const d=target[b]-src[a]-delta,abs=Math.abs(d),rank=a===b?0:1;
        if(abs<=5&&(!best||abs<best.abs-.02||Math.abs(abs-best.abs)<.02&&rank<best.rank))best={d,abs,rank,value:target[b]};}}
    return best;
  }
  function drawGuides(x,y){
    const clip=stage.getBoundingClientRect();guides.hidden=!x&&!y;
    Object.assign(guides.style,{left:clip.left+'px',top:clip.top+'px',width:clip.width+'px',height:clip.height+'px'});
    guideX.hidden=!x;guideY.hidden=!y;if(x)guideX.style.left=(x.value-clip.left)+'px';if(y)guideY.style.top=(y.value-clip.top)+'px';
  }
  globalThis.sketchGuidePointer=(d,e,nodes,sx,sy)=>{
    if(!guiding||!nodes.length){hideGuides();return null}
    // Measure the original positions once, before even an Alt-bypassed first movement.
    if(!Object.hasOwn(d,'vpGuideStart'))d.vpGuideStart=gather(nodes);
    const g=d.vpGuideStart;if(!g||e.altKey){hideGuides();return null}
    const x=bestAxis(g,0,e.clientX-sx),y=bestAxis(g,1,e.clientY-sy);
    drawGuides(x,y);return {x:e.clientX+(x?.d||0),y:e.clientY+(y?.d||0)};
  };

  const isLabel=n=>n?.localName==='text'||n?.localName==='tspan';
  const isMeta=n=>['title','desc'].includes(n.localName);
  function childTextEntries(n){
    const a=[];const walk=p=>{for(const c of p.childNodes){if(c.nodeType===Node.TEXT_NODE||c.nodeType===Node.CDATA_SECTION_NODE){
      if(p.children.length&&/^\s*[\n\r]\s*$/.test(c.nodeValue)&&p.closest('[xml\\:space]')?.getAttribute('xml:space')!=='preserve')continue;
      a.push(c);
    }else if(c.nodeType===Node.ELEMENT_NODE&&c.localName==='tspan')walk(c)}};walk(n);return a;
  }
  function labelModel(n){
    const kids=[...n.children].filter(e=>!isMeta(e));
    if(!kids.length){const entries=childTextEntries(n);return {type:'plain',initial:entries.map(e=>e.nodeValue).join('')}}
    const entries=childTextEntries(n);
    const rowMarkup=kids.every(e=>e.localName==='tspan'&&e.children.length===0&&[...e.attributes].every(a=>['x','y','dy'].includes(a.name)));
    const meaningfulOutside=entries.some(e=>e.parentElement===n&&e.nodeValue.trim());
    // Only line-based layouts may change number of rows. Glyph/superscript runs retain
    // their element identity, coordinates, IDs, attributes, nested markup and order.
    const following=kids.slice(1);
    const firstX=kids[0].getAttribute('x')||n.getAttribute('x')||'0';
    const rows=rowMarkup&&!meaningfulOutside&&kids.length>=1&&(following.length>0||kids[0].hasAttribute('x')||kids[0].hasAttribute('dy'))&&
      following.every((t,i)=>(t.getAttribute('x')||firstX)===firstX&&
        ((parseFloat(t.getAttribute('dy'))!==0&&Number.isFinite(parseFloat(t.getAttribute('dy'))))||
        (t.hasAttribute('y')&&t.getAttribute('y')!==(kids[i].getAttribute('y')||n.getAttribute('y')))));
    if(rows)return {type:'rows',kids,initial:kids.map(e=>e.textContent.replace(/^\u200b$/,'')).join('\n')};
    return {type:'runs',entries,initial:entries.map(e=>e.nodeValue)};
  }
  function updateLabel(n,m,values){
    if(m.type==='runs'){m.entries.forEach((c,i)=>{if(c.nodeValue!==values[i])c.nodeValue=values[i]});return}
    const lines=values.split('\n'),x=m.kids?.[0]?.getAttribute('x')||n.getAttribute('x')?.trim().split(/[\s,]+/)[0]||'0';
    if(m.type==='plain'){
      const meta=[...n.children].filter(isMeta);n.replaceChildren(...meta);
      if(lines.length===1){n.append(document.createTextNode(values));return;}
    }
    const existing=m.kids||[];
    lines.forEach((line,i)=>{
      let r=existing[i];if(!r){r=document.createElementNS('http://www.w3.org/2000/svg','tspan');r.setAttribute('x',x);if(i)r.setAttribute('dy','1.2em');n.append(r)}
      r.textContent=line||'\u200b';
    });existing.slice(lines.length).forEach(r=>r.remove());
  }
  function positionEditor(){
    if(!editor)return;const {n,panel}=editor;if(!root?.contains(n)){closeEditor(false);return}
    const b=n.getBoundingClientRect(),height=panel.offsetHeight,w=panel.offsetWidth;
    panel.style.left=clamp(b.left,6,Math.max(6,innerWidth-w-6))+'px';
    panel.style.top=clamp(b.bottom+6+height<=innerHeight?b.bottom+6:b.top-height-6,6,Math.max(6,innerHeight-height-6))+'px';
  }
  function closeEditor(focus=true){if(!editor)return;editor.panel.remove();editor=null;if(focus)stage.focus({preventScroll:true});}
  function edit(n,hit){
    if(!n||!root?.contains(n)||!isLabel(n)||globalThis.sketchObjectPickBlocked?.(n)||modal())return;
    closeEditor(false);select(n);
    const m=labelModel(n),panel=h('section',null,'vp-editor');panel.id='vp-editor';panel.setAttribute('role','dialog');panel.setAttribute('aria-label','原位编辑文字');
    const head=h('strong',m.type==='runs'?'编辑文字片段':'原位编辑文字');
    const hint=h('small',m.type==='runs'?'逐段保留上下标、位置和样式；需要重排请用属性里的「合并」。':'可直接换行。Ctrl + Enter 保存，Esc 取消。');
    const body=h('div',null,'vp-edit-body');panel.append(head,hint,body);const inputs=[];
    if(m.type==='runs'){
      if(!m.entries.length){notify('这个文字元素没有可编辑的文本片段。');return}
      m.entries.forEach((c,i)=>{const l=h('label',String(i+1)),v=h('input');v.type='text';v.value=c.nodeValue;v.maxLength=30000;v.setAttribute('aria-label','文字片段 '+(i+1));l.append(v);body.append(l);inputs.push(v)});
    }else {const v=h('textarea');v.rows=Math.min(6,Math.max(2,m.initial.split('\n').length));v.id='vp-edit-text';v.setAttribute('aria-label','文字内容，支持多行');v.maxLength=30000;v.value=m.initial;body.append(v);inputs.push(v)}
    function apply(){
      if(editor?.n!==n||!root.contains(n)||globalThis.sketchObjectPickBlocked?.(n)){closeEditor();return}
      const v=m.type==='runs'?inputs.map(i=>i.value):inputs[0].value;
      const changed=m.type==='runs'?v.some((s,i)=>s!==m.initial[i]):v!==m.initial;
      if(changed){const before=current();updateLabel(n,m,v);snap(before);refresh();notify('文字已更新，可一步撤销。')}
      closeEditor();
    }
    const foot=h('div',null,'vp-edit-actions');foot.append(btn('vp-edit-apply','保存','保存文字（Ctrl + Enter）',apply),btn('vp-edit-cancel','取消','放弃本次文字修改',()=>closeEditor()));
    panel.append(foot);document.body.append(panel);editor={n,panel};positionEditor();
    panel.addEventListener('keydown',e=>{if(e.isComposing||e.keyCode===229)return;if(e.key==='Escape'){stop(e);closeEditor()}else if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){stop(e);apply()}});
    const ix=m.type==='runs'?m.entries.findIndex(c=>hit?.contains?.(c)):0;const input=inputs[Math.max(0,ix)];input.focus({preventScroll:true});input.select();
  }
  globalThis.sketchViewportTextField=(n,p)=>{
    if(isLabel(n)&&!globalThis.sketchObjectPickBlocked?.(n))p.append(btn('vp-edit-open','原位编辑文字…','支持换行；保留不同样式的文字片段。',()=>edit(n.closest('text')||n,n)));
  };
  stage.addEventListener('dblclick',e=>{
    if(heldSpace||panTool||stage.dataset.drawTool!=='select'||globalThis.sketchConnectorActive?.())return;
    if(globalThis.sketch14Double?.(e)){stop(e);return}
    let hit=e.target.closest?.('text,tspan');if(!hit)hit=document.elementFromPoint(e.clientX,e.clientY)?.closest?.('text,tspan');
    const n=hit?.closest('text');if(!n||!root.contains(n)||globalThis.sketchObjectPickBlocked?.(n))return;
    stop(e);edit(n,hit);
  },true);
  globalThis.sketchViewportEditText=edit;
  new MutationObserver(()=>{if(editor&&!root?.contains(editor.n))closeEditor(false)}).observe(stage,{childList:true});
  if(!stage.hasAttribute('tabindex'))stage.tabIndex=-1;syncMode();hideGuides();
})();
