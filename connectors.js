/* Attached arrows are ordinary, self-contained SVG paths. The editor alone interprets
   their small opaque endpoint keys; never use an imported value as a selector. */
;(() => {
  'use strict';
  const host = $('connector-tools'), stage = $('stage'), draw = $('draw-tools');
  if (!host || !stage) return;
  const keyAttr='data-sketch-node', fromAttr='data-sketch-from', toAttr='data-sketch-to',
    flag='data-sketch-connector', keyOK=/^sn-[1-9][0-9]{0,10}$/, linkSelector=':scope > path[data-sketch-connector="1"]',
    allowed=new Set('g rect circle ellipse path polygon polyline text line image use'.split(' '));
  const button=document.createElement('button'), hint=document.createElement('span'), warning=document.createElement('span');
  button.type='button'; button.id='draw-connect'; button.textContent='连接线'; button.className='cnx-button';
  button.title='依次点两个图形，画一条跟随它们移动的箭头'; button.setAttribute('aria-pressed','false');
  hint.id='connector-hint'; hint.className='cnx-hint'; button.setAttribute('aria-describedby',hint.id);
  warning.id='connector-warning'; warning.className='cnx-warning'; warning.hidden=true;
  host.replaceChildren(button,hint,warning);
  const outline=document.createElement('div'); outline.className='cnx-outline'; outline.hidden=true;
  outline.setAttribute('aria-hidden','true'); document.body.append(outline);
  let active=false, source=null, doc=null, pressed=null;
  const isLink=n=>!!(n && n.parentElement===root && n.localName==='path' && n.getAttribute(flag)==='1');
  const direct=n=>!!(n && n.parentElement===root && n.namespaceURI===NS && allowed.has(n.localName) && !isLink(n));
  const short=n=>String(label(n)).replace(/\s+/g,' ').slice(0,36);
  function top(n) {
    if (!n || !root || n===root || !root.contains(n) || n.closest?.('defs,clipPath,mask,marker,pattern,filter,symbol')) return null;
    while (n && n.parentElement!==root) n=n.parentElement;
    return direct(n)?n:null;
  }
  function mark() {
    if(!active || !source || !root.contains(source)){outline.hidden=true;return;}
    const r=source.getBoundingClientRect(); outline.hidden=false;
    Object.assign(outline.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
  }
  function stateUI(){
    button.setAttribute('aria-pressed',String(active));
    hint.textContent=active?(source?'2/2 · 起点「'+short(source)+'」已选，请点终点。Esc 取消。':'1/2 · 点起点图形或图层；组内图形会连接整组。Esc 取消。'):'先点起点，再点终点；移动图形时箭头会跟随。';
    mark();
  }
  function release(){
    const p=pressed; pressed=null;
    try{if(p && stage.hasPointerCapture(p.id))stage.releasePointerCapture(p.id);}catch{/* no live pointer */}
  }
  function reset(){
    if(!active)return;
    active=false; source=null; doc=null; release();
    if(stage.dataset.drawTool==='connect'){
      stage.dataset.drawTool='select'; draw?.querySelector('[data-tool="select"]')?.setAttribute('aria-pressed','true');
    }
    stateUI();
  }
  function begin(){
    if(active){reset();notify('已取消连接。');return;}
    globalThis.sketchLayoutCancelMode?.(); globalThis.sketchDrawingCancel?.();
    active=true; source=null; doc=root; stage.dataset.drawTool='connect';
    draw?.querySelector('[data-tool="select"]')?.setAttribute('aria-pressed','false');
    stateUI(); notify('请点起点图形，也可以从左边图层列表选择。');
  }
  button.addEventListener('click',begin);
  draw?.addEventListener('click',e=>{if(active && e.target.closest('[data-tool]'))reset();},true);
  window.addEventListener('resize',mark); window.addEventListener('scroll',mark,true);
  function registry(){
    const owners=new Map(), used=new Set();
    for(const n of root.querySelectorAll('[data-sketch-node]')){
      const k=n.getAttribute(keyAttr); if(!keyOK.test(k))continue;
      used.add(k); owners.set(k,owners.has(k)?null:n);
    }
    return {owners,used};
  }
  const point=(m,x,y)=>({x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f});
  const good=p=>p && Number.isFinite(p.x) && Number.isFinite(p.y);
  const matrixOK=m=>m && [m.a,m.b,m.c,m.d,m.e,m.f].every(Number.isFinite);
  function geometryContext(){
    const base=root.getCTM(); if(!base)return null;
    const inv=base.inverse(); if(!matrixOK(inv))return null;
    const b=root.viewBox.baseVal;
    const unit=b?.width>0 && b.height>0?Math.min(b.width,b.height):Math.min(root.clientWidth||600,root.clientHeight||600);
    return {inv,unit,frames:new Map()};
  }
  function frame(n,ctx){
    if(!ctx || !direct(n))return null;
    if(ctx.frames.has(n))return ctx.frames.get(n);
    let value=null;
    try {
      const b=n.getBBox(), cm=n.getCTM(), s=getComputedStyle(n);
      if(cm && s.display!=='none' && s.visibility!=='hidden' && (b.width>0 || b.height>0)){
        const m=ctx.inv.multiply(cm), inv=m.inverse(), x=b.x+b.width/2,y=b.y+b.height/2,c=point(m,x,y);
        if(matrixOK(m)&&matrixOK(inv)&&good(c))value={n,b,m,inv,x,y,c};
      }
    }catch{/* Unmeasurable imported object: keep existing path unchanged. */}
    ctx.frames.set(n,value); return value;
  }
  // Intersect a ray in node-local coordinates. Rotated and skewed rectangles and
  // ellipses stay attached. Other objects, including groups, use their own bounds.
  function port(f,dx,dy){
    const vx=f.inv.a*dx+f.inv.c*dy, vy=f.inv.b*dx+f.inv.d*dy, w=f.b.width/2,h=f.b.height/2;
    let t;
    if(w>0&&h>0&&(f.n.localName==='ellipse'||f.n.localName==='circle'))t=1/Math.hypot(vx/w,vy/h);
    else t=Math.min(vx===0?Infinity:w/Math.abs(vx),vy===0?Infinity:h/Math.abs(vy));
    return Number.isFinite(t)?point(f.m,f.x+t*vx,f.y+t*vy):f.c;
  }
  const size=pts=>pts.reduce((v,p,i)=>i?v+Math.hypot(p.x-pts[i-1].x,p.y-pts[i-1].y):0,0);
  function route(f,g,ctx,path){
    const dx=g.c.x-f.c.x,dy=g.c.y-f.c.y,l=Math.hypot(dx,dy),u=ctx.unit;
    let a=port(f,dx,dy), b=port(g,-dx,-dy), pts=[a,b];
    // An overlap should not reverse the arrow or leave a zero-size connector.
    if(!l || ((b.x-a.x)*dx+(b.y-a.y)*dy)/l < u*.00003){
      const bounds=[f,g].flatMap(z=>[[0,0],[0,1],[1,0],[1,1]].map(([i,j])=>point(z.m,z.b.x+i*z.b.width,z.b.y+j*z.b.height)));
      const minX=Math.min(...bounds.map(v=>v.x)), maxX=Math.max(...bounds.map(v=>v.x)), minY=Math.min(...bounds.map(v=>v.y)),maxY=Math.max(...bounds.map(v=>v.y)), vb=root.viewBox.baseVal;
      const sx=vb.width>0 && minX-vb.x>vb.x+vb.width-maxX?-1:1, sy=vb.height>0 && maxY+minY<2*vb.y+vb.height?1:-1;
      const x=sx>0?maxX+u*.045:minX-u*.045,y=sy>0?maxY+u*.045:minY-u*.045;
      a=port(f,0,sy); b=port(g,sx,0); pts=[a,{x:a.x,y},{x,y},{x,y:b.y},b];
    }
    pts=pts.filter((p,i)=>!i||p.x!==pts[i-1].x||p.y!==pts[i-1].y);
    if(pts.length<2||!pts.every(good))return null;
    const dir=pts.slice(1).map((p,i)=>{const x=p.x-pts[i].x,y=p.y-pts[i].y,len=Math.hypot(x,y);return {x:x/len,y:y/len,len};});
    const last=dir[dir.length-1],total=size(pts),r=Math.min(u*.003,total*.055,last.len*.14),h=Math.min(u*.012,total*.16,last.len*.28),head=Math.min(u*.029,total*.34,last.len*.68);
    const tip=pts[pts.length-1], neck={x:tip.x-last.x*head,y:tip.y-last.y*head};
    function offset(p,d,z){return {x:p.x-d.y*z,y:p.y+d.x*z};}
    function side(z){
      const out=[offset(pts[0],dir[0],z)];
      for(let i=1;i<pts.length-1;i++){
        const prev=dir[i-1],next=dir[i],s=1+prev.x*next.x+prev.y*next.y;
        out.push(s>.15?{x:pts[i].x-z*(prev.y+next.y)/s,y:pts[i].y+z*(prev.x+next.x)/s}:offset(pts[i],next,z));
      }
      out.push(offset(neck,last,z)); return out;
    }
    let points=[...side(r),offset(neck,last,h),tip,offset(neck,last,-h),...side(-r).reverse()];
    if(path?.hasAttribute('transform')||path?.style?.transform){
      const cm=path.getCTM(); if(!cm)return null;
      const inv=ctx.inv.multiply(cm).inverse(); if(!matrixOK(inv))return null;
      points=points.map(p=>point(inv,p.x,p.y));
    }
    if(!points.every(good))return null;
    const num=v=>String(Number(v.toPrecision(10)));
    return points.map((p,i)=>(i?'L':'M')+num(p.x)+' '+num(p.y)).join('')+'Z';
  }
  function warn(count){
    const message=count?count+' 条连接线的端点缺失、编号重复或不可测，已保留原箭头形状。':'';
    if(warning.textContent!==message)warning.textContent=message;
    warning.hidden=!count;
  }
  function sync(){
    if(!root?.isConnected)return;
    const links=root.querySelectorAll(linkSelector); if(!links.length){warn(0);return;}
    const idx=registry(); let ctx; try{ctx=geometryContext();}catch{/* hidden viewport */}
    let unresolved=0;
    for(const path of links){
      const a=idx.owners.get(path.getAttribute(fromAttr)), b=idx.owners.get(path.getAttribute(toAttr));
      const f=frame(a,ctx),g=frame(b,ctx); let d=null;
      if(f&&g&&a!==b)try{d=route(f,g,ctx,path);}catch{/* immutable fallback is still ordinary SVG */}
      if(!d){unresolved++;continue;}
      if(path.getAttribute('d')!==d)path.setAttribute('d',d);
    }
    warn(unresolved);
  }
  function checkedKey(n,idx){
    if(!n.hasAttribute(keyAttr))return null;
    const k=n.getAttribute(keyAttr);
    if(!keyOK.test(k) || idx.owners.get(k)!==n)throw Error('这个对象的连接编号无效或重复，无法确定端点。未写入连接线，请先检查 SVG 源码。');
    return k;
  }
  function commit(a,b){
    const idx=registry(), ctx=geometryContext(), f=frame(a,ctx),g=frame(b,ctx);
    if(!f||!g)throw Error('端点不可见或没有可测量的大小，未写入连接线。');
    const d=route(f,g,ctx,null); if(!d)throw Error('无法定位这两个端点。');
    const before=current(), paths=root.querySelectorAll(linkSelector);
    if(root.getElementsByTagName('*').length+2>3500)throw Error('画布已达到元素数量上限。');
    for(const p of paths){idx.used.add(p.getAttribute(fromAttr));idx.used.add(p.getAttribute(toAttr));}
    let serial=1; const added=[];
    function key(n){
      const k=checkedKey(n,idx); if(k)return k;
      while(idx.used.has('sn-'+serial))serial++;
      const fresh='sn-'+serial++; idx.used.add(fresh); added.push([n,fresh]); return fresh;
    }
    const from=key(a),to=key(b),n=document.createElementNS(NS,'path');
    let id=1; while(document.getElementById('连接线'+id))id++;
    n.id='连接线'+id; n.setAttribute(flag,'1'); n.setAttribute(fromAttr,from); n.setAttribute(toAttr,to);
    n.setAttribute('fill','#296b56'); n.setAttribute('stroke','none'); n.setAttribute('d',d);
    const extra=added.reduce((sum,[,k])=>sum+keyAttr.length+k.length+4,0);
    if(before.length+extra+xml.serializeToString(n).length+8>svgLimit)throw Error('添加后会超过 SVG 大小上限。');
    try{for(const [node,k] of added)node.setAttribute(keyAttr,k); root.append(n); snap(before);}
    catch(e){n.remove(); for(const [node] of added)node.removeAttribute(keyAttr); throw e;}
    reset(); select(n); notify('已连接「'+short(a)+'」→「'+short(b)+'」。移动任一端，箭头都会跟随。');
  }
  function pick(raw,keyboard){
    if(!active)return false;
    if(doc!==root){reset();return true;}
    const n=top(raw);
    if(!n){notify('请点一个图形或组；空白处和连接线不能作为端点。');return true;}
    try{
      const idx=registry(); checkedKey(n,idx);
      if(!frame(n,geometryContext()))throw Error('这个对象不可见或没有可测量的大小，请另选一个。');
      if(!source||!root.contains(source)){source=n; stateUI();notify(hint.textContent);return true;}
      if(n===source){notify('起点和终点不能是同一个对象。请点另外一个图形或组。');return true;}
      commit(source,n);
      if(keyboard)button.focus({preventScroll:true});
    }catch(e){notify(e.message||'无法创建连接线。');}
    return true;
  }
  function remove(node){
    if(!node||!root.contains(node))return;
    if(source && (node===source||node.contains(source))){source=null;stateUI();}
    const links=root.querySelectorAll(linkSelector); if(!links.length)return;
    const {owners}=registry(), keys=new Set();
    for(const [k,owner] of owners)if(owner && (owner===node||node.contains(owner)))keys.add(k);
    for(const path of links)if(keys.has(path.getAttribute(fromAttr))||keys.has(path.getAttribute(toAttr)))path.remove();
  }
  const intercept=e=>{if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();};
  stage.addEventListener('pointerdown',e=>{
    if(!active)return; intercept(e); if(e.button!==0||e.isPrimary===false||pressed)return;
    pressed={id:e.pointerId,x:e.clientX,y:e.clientY,node:e.target};
    try{stage.setPointerCapture(e.pointerId);}catch{/* synthetic event */}
  },true);
  stage.addEventListener('pointerup',e=>{
    if(!active||!pressed||e.pointerId!==pressed.id)return;
    intercept(e);const p=pressed;release();
    if(Math.hypot(e.clientX-p.x,e.clientY-p.y)>7){notify('请分别点一下起点和终点，不用拖动。');return;}
    pick(p.node,false);
  },true);
  stage.addEventListener('pointercancel',e=>{if(pressed?.id===e.pointerId){intercept(e);release();}},true);
  stage.addEventListener('lostpointercapture',e=>{if(pressed?.id===e.pointerId)release();},true);
  window.addEventListener('keydown',e=>{if(active&&e.key==='Escape'&&!document.querySelector('dialog[open]')){intercept(e);reset();notify('已取消连接，画布没有改动。');}},true);
  globalThis.sketchIsConnector=isLink;globalThis.sketchConnectorActive=()=>active;
  globalThis.sketchConnectorReset=reset;globalThis.sketchConnectorLayerPick=(n,e)=>pick(n,e?.detail===0);
  globalThis.sketchConnectorRemove=remove;globalThis.sketchSyncConnectors=sync;
  stateUI(); sync();
})();
