/* Multiple selection is UI state, never SVG data. All layout math is in root user units. */
;(() => {
  'use strict';
  const host = $('layout-tools'), stage = $('stage');
  if (!host || !stage) return;
  const shapeSelector = 'g,path,rect,circle,ellipse,line,polyline,polygon,text,tspan,use,image';
  const noPaint = 'defs,clipPath,mask,marker,pattern,symbol,filter';
  const el = (tag, cls, value) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (value) n.textContent = value;
    return n;
  };
  const button = (id, value, title) => {
    const b = el('button', '', value);
    b.type = 'button'; b.id = id; b.title = title;
    return b;
  };
  const info = el('output'); info.id = 'layout-count'; info.setAttribute('aria-live','polite');
  const hint = el('span','layout-hint'); hint.id = 'layout-hint';
  const frameButton = button('layout-frame','框选','在画布上拖出范围，完整圈住想选的对象。');
  frameButton.setAttribute('aria-describedby','layout-hint');
  const boxIcon = document.createElementNS(NS,'svg');
  boxIcon.setAttribute('viewBox','0 0 16 16'); boxIcon.setAttribute('width','15');
  boxIcon.setAttribute('height','15'); boxIcon.setAttribute('aria-hidden','true');
  const border = document.createElementNS(NS,'rect');
  for (const [k,v] of Object.entries({x:2,y:3,width:12,height:10,rx:1,fill:'none',stroke:'currentColor','stroke-width':1.5,'stroke-dasharray':'3 1.5'})) border.setAttribute(k, v);
  boxIcon.append(border); frameButton.prepend(boxIcon);
  const actions = el('div','layout-actions'); actions.id = 'layout-actions';
  const commands = [
    ['align-left','左对齐','对齐到选区的左边缘。'],
    ['align-hcenter','水平居中','对齐到选区的水平中心。'],
    ['align-right','右对齐','对齐到选区的右边缘。'],
    ['align-top','顶对齐','对齐到选区的上边缘。'],
    ['align-vcenter','垂直居中','对齐到选区的垂直中心。'],
    ['align-bottom','底对齐','对齐到选区的下边缘。'],
    ['distribute-h','水平等距','最左和最右对象不动，让相邻对象之间的水平空隙相等。'],
    ['distribute-v','垂直等距','最上和最下对象不动，让相邻对象之间的垂直空隙相等。']
  ];
  const buttonsById = new Map();
  for (const [title,group] of [['对齐',commands.slice(0,6)],['分布',commands.slice(6)]]) {
    const line = el('div','layout-cluster');
    line.setAttribute('role','group'); line.setAttribute('aria-label',title);
    line.append(el('span','',title));
    for (const [id,name,tip] of group) {
      const b = button(id,name,tip); b.onclick = () => arrange(id,name);
      line.append(b); buttonsById.set(id,b);
    }
    actions.append(line);
  }
  host.replaceChildren(el('span','layout-kicker','排列'),frameButton,info,hint,actions);
  const overlay = el('div','sketch-layout-overlay'); overlay.setAttribute('aria-hidden','true');
  document.body.append(overlay);

  let members = new Set(), internal = false, frameMode = false, gesture = null, raf = 0;
  const valid = n => !!n && n !== root && root?.contains(n) && n.matches?.(shapeSelector) && !n.closest(noPaint);
  const isLink = n => !!(globalThis.sketchIsConnector?.(n) || n.matches?.('path[data-sketch-connector="1"]'));
  // A tspan is a text run, not an independent graphical object in all SVG renderers.
  const wholeText = n => n?.localName === 'tspan' ? n.closest('text') : n;
  const pickable = n => valid(n) && !isLink(n) && !globalThis.sketchObjectPickBlocked?.(n) && !globalThis.sketch14CaptionText?.(n);
  const soon = () => { if (!raf) raf = requestAnimationFrame(paint); };
  const fail = msg => { throw Error(msg); };
  const finite = (...v) => v.every(Number.isFinite);
  const matrix = m => {
    if (!m || !finite(m.a,m.b,m.c,m.d,m.e,m.f) || !(Math.abs(m.a*m.d-m.b*m.c) > 0))
      fail('对象的坐标变换不可用，未移动任何对象。');
    return m;
  };
  const sc = n => matrix(n.getScreenCTM?.());
  const inverse = m => matrix(m.inverse());
  const pt = (m,x,y) => ({x:m.a*x+m.c*y+m.e, y:m.b*x+m.d*y+m.f});
  const envelope = (x1,y1,x2,y2) => ({l:Math.min(x1,x2),r:Math.max(x1,x2),t:Math.min(y1,y2),b:Math.max(y1,y2)});
  const union = (a,b) => a ? ({l:Math.min(a.l,b.l),r:Math.max(a.r,b.r),
    t:Math.min(a.t,b.t),b:Math.max(a.b,b.b)}) : b;
  function shown(n) {
    if (!n.isConnected || !n.getClientRects().length) return false;
    for (let p=n; p&&p!==root.parentElement; p=p.parentElement) {
      const s=getComputedStyle(p);
      if (s.display==='none' || s.opacity==='0') return false;
    }
    const v=getComputedStyle(n).visibility;
    return v!=='hidden' && v!=='collapse';
  }
  // Project geometry into common coordinates. In particular rotated ellipses and lines
  // use their actual extents, not the wider projection of their local rectangular box.
  function bounds(n,screenToSpace=null) {
    if (!pickable(n) || !shown(n)) fail('部分对象已隐藏或无法排列，未移动任何对象。');
    const local=sc(n), m=screenToSpace?matrix(screenToSpace.multiply(local)):local;
    const b=n.getBBox(), {x,y,width:w,height:h}=b;
    if (!finite(x,y,w,h) || (w<=0&&h<=0)) fail('部分对象没有可测量的边界，未移动任何对象。');
    let out;
    if (n.localName==='ellipse' || n.localName==='circle') {
      const c=pt(m,x+w/2,y+h/2), rx=Math.hypot(m.a*w/2,m.c*h/2), ry=Math.hypot(m.b*w/2,m.d*h/2);
      out=envelope(c.x-rx,c.y-ry,c.x+rx,c.y+ry);
    } else if (n.localName==='line') {
      const a=pt(m,n.x1.baseVal.value,n.y1.baseVal.value), z=pt(m,n.x2.baseVal.value,n.y2.baseVal.value);
      out=envelope(a.x,a.y,z.x,z.y);
    } else if (['polygon','polyline'].includes(n.localName) && n.points?.numberOfItems) {
      for (let i=0;i<n.points.numberOfItems;i++) {
        const v=n.points.getItem(i), p=pt(m,v.x,v.y); out=union(out,envelope(p.x,p.y,p.x,p.y));
      }
    } else {
      for (const [u,v] of [[x,y],[x+w,y],[x+w,y+h],[x,y+h]]) {
        const p=pt(m,u,v); out=union(out,envelope(p.x,p.y,p.x,p.y));
      }
    }
    if (!out || !finite(out.l,out.r,out.t,out.b)) fail('部分对象的边界不可用，未移动任何对象。');
    return out;
  }
  function hasNested(set) {
    // Walk ancestors instead of comparing every pair (large box selections).
    for (const n of set) for (let p=n.parentElement;p&&p!==root;p=p.parentElement) if (set.has(p)) return true;
    return false;
  }
  function choose(items) {
    const set = new Set(items);
    if (hasNested(set)) {notify('不能同时排列一个组和里面的对象。请先取消其中一个。');return false;}
    members=set; internal=true;
    try {select(set.size===1?set.values().next().value:null);} finally {internal=false;}
    ui(); return true;
  }
  function toggle(raw) {
    const n=wholeText(raw);
    if (!pickable(n)) {notify('自动连接线会跟随图形。请多选要排列的图形。');return;}
    if (!members.has(n)) {
      try {bounds(n);} catch(ex) {notify(ex.message);return;}
    }
    const next=new Set(members);
    if (next.has(n)) next.delete(n); else next.add(n);
    if (choose(next)) notify(next.size?'已选 '+next.size+' 个对象。':'已取消选择。');
  }
  function ui() {
    const count=members.size;
    info.textContent = count ? '已选 '+count+' 个' : '';
    host.dataset.count=String(count); info.dataset.count=String(count);
    frameButton.setAttribute('aria-pressed',String(frameMode)); stage.dataset.layoutFrame=String(frameMode);
    actions.hidden=count<2;
    for (const [id,b] of buttonsById) b.disabled=count<(id.startsWith('distribute')?3:2);
    hint.textContent = frameMode ? '拖框完整圈住图形。按住 Shift 可加选，Esc 退出。' :
      count>=2 ? (count===2?'可对齐；再选一个就能等距分布。':'可对齐或等距分布；拖动选区内的图形可一起移动。') :
      '按住 Shift 点选画布或图层，也可以拖框多选。';
    if (count>=2) {
      $('selected').textContent = '已选 '+count+' 个对象';
      const f=$('fields'); f.textContent='在画布上方排列多个对象。单击一个对象，可继续改颜色、文字或使用 Agent 修改单。';
    }
    const a=$('agent');
    if (a) {
      if (count>=2) {a.disabled=true;a.dataset.layoutDisabled='true';}
      else if (a.dataset.layoutDisabled) {a.disabled=false;delete a.dataset.layoutDisabled;}
    }
    soon();
  }
  function sync(origin) {
    if (!internal) {
      if (origin==='select' || (selected && (members.size!==1 || !members.has(wholeText(selected))))) {
        const n=wholeText(selected); members=new Set(pickable(n)?[n]:[]);
      } else if (!selected && members.size===1) members.clear();
      else if (members.size && [...members].some(n=>!pickable(n))) members=new Set([...members].filter(pickable));
    }
    ui();
  }
  globalThis.sketchLayoutSync=sync;
  globalThis.sketchLayoutHas=n=>members.size>=2&&members.has(n); globalThis.sketchLayoutMembers=()=>[...members]; globalThis.sketchObjectChooseMany=items=>{const a=[...items];return a.every(pickable)&&choose(a)};
  function stopMode() { frameMode=false; abortGesture(); ui(); }
  globalThis.sketchLayoutCancelMode=stopMode;
  globalThis.sketchLayoutReset=()=>{abortGesture();members.clear();frameMode=false;ui();};
  globalThis.sketchLayerToggle=(n,e)=>{
    if (globalThis.sketchConnectorActive?.()) return false;
    if (!e.shiftKey) return false;
    e.preventDefault(); toggle(n); return true;
  };
  frameButton.onclick=()=>{
    if (frameMode) {stopMode();notify('已退出框选。');return;}
    globalThis.sketchConnectorReset?.();
    document.getElementById('draw-select')?.click();
    frameMode=true; ui(); notify('在画布上按住并拖动，完整圈住要排列的对象。');
  };
  $('draw-tools')?.addEventListener('click',e=>{
    if (frameMode && e.target.closest('button[data-tool]')) stopMode();
  });

  function mark(cls,r,clip) {
    const n=el('i',cls);
    const pad=cls==='sketch-layout-outline'?2:0;
    n.style.left=(r.l-clip.left-pad)+'px'; n.style.top=(r.t-clip.top-pad)+'px';
    n.style.width=Math.max(1,r.r-r.l+2*pad)+'px'; n.style.height=Math.max(1,r.b-r.t+2*pad)+'px';
    return n;
  }
  function paint() {
    raf=0;
    const framing=gesture?.kind==='frame';
    if (members.size<2 && !framing) {overlay.hidden=true;overlay.replaceChildren();return;}
    const clip=stage.getBoundingClientRect(); overlay.hidden=false;
    Object.assign(overlay.style,{left:clip.left+'px',top:clip.top+'px',width:clip.width+'px',height:clip.height+'px'});
    const frag=document.createDocumentFragment(); let combined=null;
    if (members.size>=2) for (const n of members) {
      try {const r=bounds(n); if(members.size<=180) frag.append(mark('sketch-layout-outline',r,clip)); else combined=union(combined,r);} catch { /* no ghost from a stale/detached item */ }
    }
    if (combined) frag.append(mark('sketch-layout-outline',combined,clip));
    if (framing) frag.append(mark('sketch-layout-frame',envelope(gesture.sx,gesture.sy,gesture.x,gesture.y),clip));
    overlay.replaceChildren(frag);
  }
  window.addEventListener('resize',soon); window.addEventListener('scroll',soon,true);
  if ('ResizeObserver' in window) new ResizeObserver(soon).observe(stage);

  function records() {
    if (!root?.isConnected || hasNested(members)) fail('选择含有父组和子对象，请重新选择。');
    const rootScreen=sc(root), toRoot=inverse(rootScreen);
    return [...members].map(n=>{
      const box=bounds(n,toRoot);
      // Translate is prepended to the original transform list, so convert the world
      // displacement into the PARENT'S coordinate system, not the object's own axes.
      const toParent=matrix(inverse(sc(n.parentElement)).multiply(rootScreen));
      return {n,box,toParent,tr:n.getAttribute('transform'),dx:0,dy:0};
    });
  }
  function restore(list) {
    for (const {n,tr} of list) if (tr===null) n.removeAttribute('transform'); else n.setAttribute('transform',tr);
  }
  const tiny = x=>Math.abs(x) <= 1e-11;
  const fmt = x=>String(Number(x.toPrecision(13)));
  function write(list) {
    // Validate every result before writing the first one. On no-ops retain original bytes.
    const plan=list.map(r=>{
      if (!pickable(r.n)) fail('选择已变化，请重新选择。');
      const m=r.toParent,x=m.a*r.dx+m.c*r.dy,y=m.b*r.dx+m.d*r.dy;
      if (!finite(x,y)) fail('计算位置失败，未移动任何对象。');
      return tiny(r.dx)&&tiny(r.dy) ? r.tr : sketchTranslateTransform(r.tr,x,y);
    });
    for (let i=0;i<list.length;i++) {
      const n=list[i].n,v=plan[i]; if(n.getAttribute('transform')===v)continue;
      if(v===null)n.removeAttribute('transform');else n.setAttribute('transform',v);
    }
    globalThis.sketchSyncConnectors?.();
  }
  function commit(list,before,message) {
    if (!list.some(r=>!tiny(r.dx)||!tiny(r.dy))) {notify('这些对象的位置已经符合要求。');return;}
    try {write(list);} catch(ex) {restore(list);globalThis.sketchSyncConnectors?.();throw ex;}
    snap(before); refresh(); notify(message+'，可一步撤销。');
  }
  function arrange(id,name) {
    const distribution=id.startsWith('distribute');
    if (members.size<(distribution?3:2)) return;
    try {
      const a=records(), region=a.map(r=>r.box).reduce(union,null);
      if (distribution) {
        const horizontal=id==='distribute-h', lo=horizontal?'l':'t', hi=horizontal?'r':'b', shift=horizontal?'dx':'dy';
        a.sort((u,v)=>u.box[lo]-v.box[lo] || u.box[hi]-v.box[hi]);
        const total=a.reduce((s,r)=>s+r.box[hi]-r.box[lo],0);
        const gap=(a[a.length-1].box[hi]-a[0].box[lo]-total)/(a.length-1);
        let edge=a[0].box[hi]+gap;
        for(let i=1;i<a.length-1;i++) {
          const r=a[i]; r[shift]=edge-r.box[lo]; edge+=r.box[hi]-r.box[lo]+gap;
        }
      } else {
        for (const r of a) {
          const b=r.box;
          if(id==='align-left')r.dx=region.l-b.l;
          else if(id==='align-right')r.dx=region.r-b.r;
          else if(id==='align-hcenter')r.dx=(region.l+region.r-b.l-b.r)/2;
          else if(id==='align-top')r.dy=region.t-b.t;
          else if(id==='align-bottom')r.dy=region.b-b.b;
          else if(id==='align-vcenter')r.dy=(region.t+region.b-b.t-b.b)/2;
        }
      }
      commit(a,current(),'已将 '+a.length+' 个对象'+name);
    } catch(ex) {notify(ex.message);}
  }

  function hitOf(e) { let n=wholeText(e.target.closest?.(shapeSelector));if(valid(n)&&globalThis.sketch14Pick)n=globalThis.sketch14Pick(n,e,false);return valid(n)?n:null; }
  function capture(id) {try{stage.setPointerCapture(id);}catch{/* synthetic input */}}
  function release(id) {try{if(stage.hasPointerCapture(id))stage.releasePointerCapture(id);}catch{/* already released */}}
  function take(e) {if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();}
  function abortGesture() {
    const d=gesture; gesture=null;
    if (d) {
      if (d.kind==='move'&&d.moved&&d.doc===root) {restore(d.list);globalThis.sketchSyncConnectors?.();}
      release(d.id);
    }
    soon();
  }
  function boxed(box,seed) {
    const out=new Set(seed), slack=.8;
    const inside=r=>r.l>=box.l-slack&&r.r<=box.r+slack&&r.t>=box.t-slack&&r.b<=box.b+slack;
    let skipped=0;
    function visit(parent) {
      for(const raw of parent.children) {
        const n=wholeText(raw);
        if(n!==raw || !pickable(n))continue;
        let r;try{r=bounds(n);}catch{continue;}
        if (inside(r)) {
          if(out.has(n))continue;
          const clash=[...seed].some(x=>x!==n&&(x.contains(n)||n.contains(x)));
          if(clash)skipped++; else out.add(n);
        } else if(n.localName==='g' && r.r>=box.l-slack&&r.l<=box.r+slack&&r.b>=box.t-slack&&r.t<=box.b+slack) visit(n);
      }
    }
    visit(root); return {out,skipped};
  }
  globalThis.sketchLayoutBeforePointer=e=>{
    if(e.button!==0 || e.isPrimary===false || stage.dataset.drawTool!=='select' || globalThis.sketchConnectorActive?.())return false;
    const hit=hitOf(e);
    if(frameMode || (e.shiftKey&&!hit)) {
      take(e);abortGesture();gesture={kind:'frame',doc:root,id:e.pointerId,sx:e.clientX,sy:e.clientY,x:e.clientX,y:e.clientY,
        seed:e.shiftKey?new Set(members):new Set(),add:e.shiftKey,hit};capture(e.pointerId);soon();return true;
    }
    if(e.shiftKey) {take(e);toggle(hit);return true;}
    if(members.size>=2&&!e.altKey&&hit) {
      const owner=[...members].find(n=>n===hit||n.contains(hit));
      if(owner) {
        take(e);
        try {
          const list=records();gesture={kind:'move',id:e.pointerId,doc:root,sx:e.clientX,sy:e.clientY,list,before:current(),toRoot:inverse(sc(root)),owner,moved:false};
          capture(e.pointerId);
        } catch(ex){notify(ex.message);}
        return true;
      }
    }
    return false;
  };
  function previewMove(d,e) {
    if(!d.moved&&Math.hypot(e.clientX-d.sx,e.clientY-d.sy)<3)return false;
    const g=globalThis.sketchGuidePointer?.(d,e,d.list.map(r=>r.n),d.sx,d.sy);
    const dx=(g?.x??e.clientX)-d.sx,dy=(g?.y??e.clientY)-d.sy;
    d.moved=true;
    for(const r of d.list) {r.dx=d.toRoot.a*dx+d.toRoot.c*dy;r.dy=d.toRoot.b*dx+d.toRoot.d*dy;}
    write(d.list);soon();return true;
  }
  stage.addEventListener('pointermove',e=>{
    const d=gesture;if(!d||d.id!==e.pointerId)return;take(e);
    if(d.doc!==root){abortGesture();return;}
    try {
      if(d.kind==='frame'){d.x=e.clientX;d.y=e.clientY;soon();}
      else previewMove(d,e);
    } catch(ex){abortGesture();notify(ex.message);}
  },true);
  stage.addEventListener('pointerup',e=>{
    const d=gesture;if(!d||d.id!==e.pointerId)return;take(e);
    gesture=null;release(d.id);
    try {
      if(d.doc!==root)return;
      if(d.kind==='frame') {
        frameMode=false;
        if(Math.hypot(d.sx-e.clientX,d.sy-e.clientY)<3) {
          if(d.hit&&d.add)toggle(d.hit);else if(d.hit&&pickable(d.hit))choose([d.hit]);else if(!d.add)choose([]);
          notify(members.size?'已选 '+members.size+' 个对象。':'未选中对象。点“框选”后拖出范围。');
        } else {
          const {out,skipped}=boxed(envelope(d.sx,d.sy,e.clientX,e.clientY),d.seed);
          if(choose(out))notify((out.size?'已选 '+out.size+' 个对象。':'未圈中完整对象。')+(skipped?'已跳过与原选择嵌套的组或子对象。':''));
        }
      } else if(!previewMove(d,e)) choose([d.owner]);
      else {snap(d.before);refresh();notify('已移动 '+d.list.length+' 个对象，可一步撤销。');}
    } catch(ex) {if(d.kind==='move'){restore(d.list);globalThis.sketchSyncConnectors?.();}notify(ex.message);}
    finally {ui();}
  },true);
  const interrupted=e=>{if(gesture?.id===e.pointerId){take(e);abortGesture();notify('已取消此次拖动。');}};
  stage.addEventListener('pointercancel',interrupted,true);stage.addEventListener('lostpointercapture',interrupted,true);
  window.addEventListener('blur',abortGesture);
  window.addEventListener('keydown',e=>{
    if(document.querySelector('dialog[open]')||e.target?.matches?.('input,textarea,select,[contenteditable=true]')||e.target?.closest?.('.b14-popup'))return;
    if(e.key==='Escape'&&(frameMode||gesture||members.size>=2)) {
      take(e);const hadGesture=!!gesture||frameMode;stopMode();
      if(!hadGesture) choose([]);notify(hadGesture?'已取消此次操作。':'已取消多选。');return;
    }
    if(members.size<2||e.altKey||e.ctrlKey||e.metaKey||gesture)return;
    const fromToolbar=e.target?.closest?.('button, [role=toolbar]');
    if(fromToolbar && !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
    if(fromToolbar?.closest?.('#draw-tools'))return;
    const dirs={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    if(!dirs[e.key])return;take(e);
    try {const a=records(),m=e.shiftKey?10:1,[x,y]=dirs[e.key];for(const r of a){r.dx=x*m;r.dy=y*m;}commit(a,current(),'已移动 '+a.length+' 个对象');}
    catch(ex){notify(ex.message);}
  },true);
  sync();
})();

