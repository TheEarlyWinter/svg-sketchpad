/* Attached arrows and shared branch rails are self-contained SVG paths. The
   editor interprets small opaque endpoint keys, never as selectors. */
;(() => {
  'use strict';
  const host = $('connector-tools'), stage = $('stage'), draw = $('draw-tools');
  if (!host || !stage) return;
  const keyAttr='data-sketch-node', fromAttr='data-sketch-from', toAttr='data-sketch-to',
    flag='data-sketch-connector', keyOK=/^sn-[1-9][0-9]{0,10}$/, linkSelector='path[data-sketch-connector="1"]', labelAttr='data-sketch-link-label',
    branchSelector='g[data-sketch-branch="1"]', stemSelector='path[data-sketch-branch-stem="1"]', maxTargets=12,
    allowed=new Set('g rect circle ellipse path polygon polyline text line image use'.split(' '));
  const button=document.createElement('button'), hint=document.createElement('span'), warning=document.createElement('span');
  button.type='button'; button.id='draw-connect'; button.textContent='连接线'; button.className='cnx-button';
  button.title='依次点两个图形，画一条跟随它们移动的箭头'; button.setAttribute('aria-pressed','false');
  hint.id='connector-hint'; hint.className='cnx-hint'; button.setAttribute('aria-describedby',hint.id);
  warning.id='connector-warning'; warning.className='cnx-warning'; warning.hidden=true;
  const toolBtn=(id,s,title)=>{const b=document.createElement('button');b.type='button';b.id=id;b.className='cnx-button';b.textContent=s;b.title=title;b.setAttribute('aria-pressed','false');b.setAttribute('aria-describedby',hint.id);return b;};
  const orth=toolBtn('draw-orthogonal','直角连接','先点起点再点终点；自动用横竖折线连接');
  const branch=toolBtn('draw-branch','一对多','先点一个起点，再点至少两个终点，共享一段主干');
  const finish=toolBtn('finish-branch','完成分支','完成当前起点及多个终点的分支连线');finish.removeAttribute('aria-pressed');
  host.replaceChildren(button,orth,branch,finish,hint,warning);
  const outline=document.createElement('div'); outline.className='cnx-outline'; outline.hidden=true;
  outline.setAttribute('aria-hidden','true'); document.body.append(outline);
  let active=false, mode='pair', source=null, targets=[], doc=null, pressed=null;
  const targetOutlines=new Map();
  const defs='defs,clipPath,mask,marker,pattern,filter,symbol';
  const branchOf=n=>n?.parentElement?.matches?.(branchSelector)?n.parentElement:null;
  const isPathLink=n=>!!(n&&root?.contains(n)&&n.matches?.(linkSelector)&&!n.closest(defs));
  const isLink=n=>isPathLink(n)||!!(n&&root?.contains(n)&&!n.closest(defs)&&(n.matches?.(branchSelector)||(n.matches?.(stemSelector)&&branchOf(n))));
  const direct=n=>!!(n && n.parentElement===root && n.namespaceURI===NS && allowed.has(n.localName) && !isLink(n) && !n.hasAttribute(labelAttr));
  const short=n=>String(label(n)).replace(/\s+/g,' ').slice(0,36);
  function top(n) {
    if (!n || !root || n===root || !root.contains(n) || n.closest?.('defs,clipPath,mask,marker,pattern,filter,symbol')) return null;
    while (n && n.parentElement!==root) n=n.parentElement;
    return direct(n)?n:null;
  }
  function mark() {
    const live=new Set(active&&mode==='branch'?targets.filter(n=>root.contains(n)):[]);
    for(const [n,h] of targetOutlines)if(!live.has(n)){h.remove();targetOutlines.delete(n);}
    const clip=stage.getBoundingClientRect();
    function drawOutline(n,h){
      const r=n.getBoundingClientRect(),x=Math.max(clip.left,r.left),y=Math.max(clip.top,r.top),
        w=Math.min(clip.right,r.right)-x,z=Math.min(clip.bottom,r.bottom)-y;
      h.hidden=w<=0||z<=0;if(h.hidden)return;
      Object.assign(h.style,{left:x+'px',top:y+'px',width:w+'px',height:z+'px'});
    }
    if(!active||!source||!root.contains(source))outline.hidden=true;else drawOutline(source,outline);
    for(const n of live){
      let h=targetOutlines.get(n);
      if(!h){h=document.createElement('div');h.className='cnx-outline cnx-target-outline';h.setAttribute('aria-hidden','true');document.body.append(h);targetOutlines.set(n,h);}
      drawOutline(n,h);
    }
  }
  function stateUI(){
    for(const [tool,b] of [['pair',button],['orthogonal',orth],['branch',branch]])b.setAttribute('aria-pressed',String(active&&tool===mode));
    finish.hidden=!active||mode!=='branch';finish.disabled=targets.length<2;
    if(active&&mode==='branch')hint.textContent=source?'起点「'+short(source)+'」；已选 '+targets.length+' 个终点。点选或取消终点，再点「完成分支」或按 Enter。Esc 取消。':'先点起点，然后选择至少两个不同终点。';
    else hint.textContent=active?(source?'2/2 · 起点「'+short(source)+'」已选，请点终点。Esc 取消。':'1/2 · 点起点图形或图层；组内图形会连接整组。Esc 取消。'):'选择普通箭头、自动直角或一对多；所有端点均随图形移动。';
    mark();
  }
  function release(){
    const p=pressed; pressed=null;
    try{if(p && stage.hasPointerCapture(p.id))stage.releasePointerCapture(p.id);}catch{/* no live pointer */}
  }
  function reset(){
    if(!active)return;
    active=false; mode='pair';source=null;targets=[];doc=null;release();
    if(stage.dataset.drawTool==='connect'){
      stage.dataset.drawTool='select'; draw?.querySelector('[data-tool="select"]')?.setAttribute('aria-pressed','true');
    }
    stateUI();
  }
  function begin(kind){
    if(active&&mode===kind){reset();notify('已取消连接。');return;}
    reset();globalThis.sketchLayoutCancelMode?.();globalThis.sketchDrawingCancel?.();
    active=true;mode=kind;source=null;targets=[];doc=root;stage.dataset.drawTool='connect';
    draw?.querySelector('[data-tool="select"]')?.setAttribute('aria-pressed','false');
    stateUI();notify(hint.textContent);
  }
  button.addEventListener('click',()=>begin('pair'));orth.addEventListener('click',()=>begin('orthogonal'));branch.addEventListener('click',()=>begin('branch'));
  finish.addEventListener('click',()=>finishBranch());
  draw?.addEventListener('click',e=>{if(active && e.target.closest('[data-tool]'))reset();},true);
  window.addEventListener('resize',mark); window.addEventListener('scroll',mark,true);window.addEventListener('sketch-viewport-change',mark);
  function registry(scope=root){
    const owners=new Map(), used=new Set();
    for(const n of scope.querySelectorAll('[data-sketch-node]')){
      const k=n.getAttribute(keyAttr); if(!keyOK.test(k))continue;
      used.add(k); owners.set(k,owners.has(k)?null:n);
    }
    return {owners,used};
  }
  const point=(m,x,y)=>({x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f});
  const good=p=>p && Number.isFinite(p.x) && Number.isFinite(p.y);
  const matrixOK=m=>m && [m.a,m.b,m.c,m.d,m.e,m.f].every(Number.isFinite);
  function geometryContext(r=root){
    const base=r.getScreenCTM(); if(!base)return null;
    const inv=base.inverse(); if(!matrixOK(inv))return null;
    const b=r.viewBox.baseVal;
    const unit=b?.width>0 && b.height>0?Math.min(b.width,b.height):Math.min(r.clientWidth||600,r.clientHeight||600);
    return {r,inv,unit,frames:new Map()};
  }
  function frame(n,ctx){
    if(!ctx || !n || !ctx.r.contains(n) || !allowed.has(n.localName) || n.closest(defs) || n.hasAttribute(flag) || n.hasAttribute(labelAttr) || n.matches(branchSelector+','+stemSelector))return null;
    if(ctx.frames.has(n))return ctx.frames.get(n);
    let value=null;
    try {
      const b=n.getBBox(), cm=n.getScreenCTM(), s=getComputedStyle(n);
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
  const boundsOf=f=>[[0,0],[0,1],[1,0],[1,1]].map(([i,j])=>point(f.m,f.b.x+i*f.b.width,f.b.y+j*f.b.height)).reduce((b,p)=>({
    minX:Math.min(b.minX,p.x),maxX:Math.max(b.maxX,p.x),minY:Math.min(b.minY,p.y),maxY:Math.max(b.maxY,p.y)
  }),{minX:Infinity,maxX:-Infinity,minY:Infinity,maxY:-Infinity});
  const commandPoints=(path,ctx,pts)=>{
    const cm=path.getScreenCTM();if(!cm)return null;
    const m=ctx.inv.multiply(cm).inverse();if(!matrixOK(m))return null;
    const num=v=>String(Number(v.toPrecision(10)));
    return pts.filter((p,i)=>!i||Math.hypot(p.x-pts[i-1].x,p.y-pts[i-1].y)>ctx.unit*1e-8)
      .map((p,i)=>{const q=point(m,p.x,p.y);return (i?'L':'M')+num(q.x)+' '+num(q.y);}).join(' ');
  };
  const size=pts=>pts.reduce((v,p,i)=>i?v+Math.hypot(p.x-pts[i-1].x,p.y-pts[i-1].y):0,0);
  function route(f,g,ctx,path){
    const dx=g.c.x-f.c.x,dy=g.c.y-f.c.y,l=Math.hypot(dx,dy),u=ctx.unit;
    let a=port(f,dx,dy), b=port(g,-dx,-dy), pts=[a,b];
    // An overlap should not reverse the arrow or leave a zero-size connector.
    if(!l || ((b.x-a.x)*dx+(b.y-a.y)*dy)/l < u*.00003){
      const bounds=[f,g].flatMap(z=>[[0,0],[0,1],[1,0],[1,1]].map(([i,j])=>point(z.m,z.b.x+i*z.b.width,z.b.y+j*z.b.height)));
      const minX=Math.min(...bounds.map(v=>v.x)), maxX=Math.max(...bounds.map(v=>v.x)), minY=Math.min(...bounds.map(v=>v.y)),maxY=Math.max(...bounds.map(v=>v.y)), vb=ctx.r.viewBox.baseVal;
      const sx=vb.width>0 && minX-vb.x>vb.x+vb.width-maxX?-1:1, sy=vb.height>0 && maxY+minY<2*vb.y+vb.height?1:-1;
      const x=sx>0?maxX+u*.045:minX-u*.045,y=sy>0?maxY+u*.045:minY-u*.045;
      a=port(f,0,sy); b=port(g,sx,0); pts=[a,{x:a.x,y},{x,y},{x,y:b.y},b];
    }
    // Keep an untouched v0.4 arrow as its original ordinary filled path.
    if(path?.getAttribute('data-sketch-link-style')==='1'){
      const mode=path.getAttribute('data-sketch-route')||'straight', num=v=>String(Number(v.toPrecision(10)));
      const mat=ctx.inv.multiply(path.getScreenCTM()).inverse();
      if(!matrixOK(mat))return null;
      const cmdPoint=p=>{const q=point(mat,p.x,p.y);return num(q.x)+' '+num(q.y);};
      if(pts.length===2&&mode==='orthogonal'){
        const fa=boundsOf(f),gb=boundsOf(g),gx=Math.max(gb.minX-fa.maxX,fa.minX-gb.maxX),
          gy=Math.max(gb.minY-fa.maxY,fa.minY-gb.maxY);
        const horiz=gx>0&&gy<=0?true:gy>0&&gx<=0?false:Math.abs(dx)>=Math.abs(dy);
        const dir=horiz?(Math.sign(dx)||1):(Math.sign(dy)||1);
        const aa=port(f,horiz?dir:0,horiz?0:dir),bb=port(g,horiz?-dir:0,horiz?0:-dir);
        const mid=horiz?(aa.x+bb.x)/2:(aa.y+bb.y)/2;
        pts=horiz?[aa,{x:mid,y:aa.y},{x:mid,y:bb.y},bb]:[aa,{x:aa.x,y:mid},{x:bb.x,y:mid},bb];
      }else if(pts.length===2&&mode==='curve'){
        const lx=b.x-a.x,ly=b.y-a.y,ll=Math.hypot(lx,ly)||1,bend=Math.min(ll*.28,u*.18);
        const c={x:(a.x+b.x)/2-ly*bend/ll,y:(a.y+b.y)/2+lx*bend/ll};
        return 'M'+cmdPoint(a)+' Q'+cmdPoint(c)+' '+cmdPoint(b);
      }
      return pts.filter((p,i)=>!i||p.x!==pts[i-1].x||p.y!==pts[i-1].y).map((p,i)=>(i?'L':'M')+cmdPoint(p)).join(' ');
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
    if(path && (path.parentElement!==ctx.r || path.hasAttribute('transform')||path.style?.transform)){
      const cm=path.getScreenCTM(); if(!cm)return null;
      const inv=ctx.inv.multiply(cm).inverse(); if(!matrixOK(inv))return null;
      points=points.map(p=>point(inv,p.x,p.y));
    }
    if(!points.every(good))return null;
    const num=v=>String(Number(v.toPrecision(10)));
    return points.map((p,i)=>(i?'L':'M')+num(p.x)+' '+num(p.y)).join('')+'Z';
  }
  // Branch paths use ordinary from/to keys. Only a direct managed group
  // with a single stem and a shared origin takes the bus-style route.
  function routeBranch(group,rows,ctx){
    const out=new Map(),stem=[...group.children].filter(n=>n.matches?.(stemSelector));
    if(stem.length!==1||!ctx||rows.length>maxTargets||!rows.length||
      rows.some(row=>row.from!==rows[0].from||row.path.getAttribute('data-sketch-link-style')!=='1'))return out;
    const live=rows.filter(row=>row.f&&row.g&&row.a!==row.b);if(!live.length)return out;
    const f=live[0].f,bs=boundsOf(f),d=live.map(o=>({x:o.g.c.x-f.c.x,y:o.g.c.y-f.c.y}));
    let sx=d.reduce((a,p)=>a+p.x,0),sy=d.reduce((a,p)=>a+p.y,0);
    if(Math.hypot(sx,sy)<ctx.unit*.02){const q=d.reduce((a,p)=>Math.hypot(p.x,p.y)>Math.hypot(a.x,a.y)?p:a,d[0]);sx=q.x;sy=q.y;}
    const h=Math.abs(sx)>=Math.abs(sy),dir=Math.sign(h?sx:sy)||1,up=p=>(h?p.x:p.y)*dir,side=p=>h?p.y:p.x,make=(u,v)=>h?{x:u*dir,y:v}:{x:v,y:u*dir};
    const src=port(f,h?dir:0,h?0:dir),origin=up(src),low=h?bs.minY:bs.minX,high=h?bs.maxY:bs.maxX,u=ctx.unit;
    let positive=Infinity;
    for(const {g} of live){const q=port(g,h?-dir:0,h?0:-dir),gap=up(q)-origin;if(gap>u*.001)positive=Math.min(positive,gap);}
    const joint=origin+(Number.isFinite(positive)?positive*.42:u*.075),hub=make(joint,side(src));
    const mainD=commandPoints(stem[0],ctx,[src,hub]);
    if(mainD&&stem[0].getAttribute('d')!==mainD)stem[0].setAttribute('d',mainD);
    for(const {g,path} of live){
      const inward=up(g.c)>joint?1:-1,q=port(g,h?-dir*inward:0,h?0:-dir*inward),
        before=up(q)-joint,away=side(q)-side(src);let pts=[hub,make(joint,side(q)),q];
      // Backward targets use an outside dogleg rather than crossing the source.
      if(inward<0||before<=u*.0001){
        const clear=away>=0?Math.max(high,side(q))+u*.044:Math.min(low,side(q))-u*.044;
        const track=up(q)-inward*u*.038;
        pts=[hub,make(joint,clear),make(track,clear),make(track,side(q)),q];
      }
      const d=commandPoints(path,ctx,pts);if(d&&d.includes('L'))out.set(path,d);
    }
    return out;
  }
  function warn(count){
    const message=count?count+' 条连接线的端点缺失、编号重复或不可测，已保留原箭头形状。':'';
    if(warning.textContent!==message)warning.textContent=message;
    warning.hidden=!count;
  }
  function routeOn(r){
    if(!r?.isConnected)return {unresolved:0,count:0};
    const links=[...r.querySelectorAll(linkSelector)].filter(n=>!n.closest(defs));
    if(!links.length)return {unresolved:0,count:0};
    const idx=registry(r),labels=new Map(),dupes=new Set(),ids=new Set();
    for(const n of r.querySelectorAll('text[data-sketch-link-label]')){
      const k=n.getAttribute(labelAttr);if(!labels.has(k))labels.set(k,[]);
      labels.get(k).push(n);
    }
    for(const n of links){if(ids.has(n.id))dupes.add(n.id);ids.add(n.id);}
    let ctx;try{ctx=geometryContext(r);}catch{ /* hidden SVG */ }
    let unresolved=0;
    const rows=links.map(path=>{const from=path.getAttribute(fromAttr),a=idx.owners.get(from),b=idx.owners.get(path.getAttribute(toAttr));return {path,from,a,b,f:frame(a,ctx),g:frame(b,ctx)};});
    const grouped=new Map(),routes=new Map();
    for(const row of rows){const k=branchOf(row.path);if(k){if(!grouped.has(k))grouped.set(k,[]);grouped.get(k).push(row);}}
    for(const [group,branches] of grouped)try{for(const [path,d] of routeBranch(group,branches,ctx))routes.set(path,d);}catch{/* static fallback on invalid branch */}
    for(const {path,a,b,f,g} of rows){
      let d=routes.get(path)||null;
      if(!branchOf(path)&&f&&g&&a!==b)try{d=route(f,g,ctx,path);}catch{/* immutable fallback */}
      if(!d){unresolved++;continue;}
      if(path.getAttribute('d')!==d)path.setAttribute('d',d);
      if(!path.id||dupes.has(path.id))continue;
      for(const text of labels.get(path.id)||[]){
        try{
          const p=path.getPointAtLength(path.getTotalLength()/2),host=text.parentElement.getScreenCTM().inverse();
          const at=point(host.multiply(path.getScreenCTM()),p.x,p.y);if(!good(at))continue;
          const x=Number(at.x.toPrecision(9)),y=Number(at.y.toPrecision(9));
          if(!globalThis.sketchAppearanceText?.reposition?.(text,x,y)){
            for(const [k,v] of [['x',x],['y',y]])if(text.getAttribute(k)!==String(v))text.setAttribute(k,v);
          }
        }catch{/* unmounted label */}
      }
    }
    return {unresolved,count:links.length};
  }
  function sync(){const v=routeOn(root);warn(v.unresolved);}
  globalThis.sketchRouteOn=routeOn;
  function checkedKey(n,idx){
    if(!n.hasAttribute(keyAttr))return null;
    const k=n.getAttribute(keyAttr);
    if(!keyOK.test(k) || idx.owners.get(k)!==n)throw Error('这个对象的连接编号无效或重复，无法确定端点。未写入连接线，请先检查 SVG 源码。');
    return k;
  }
  function commit(a,ends,kind){
    if([a,...ends].some(n=>!direct(n)||globalThis.sketchObjectPickBlocked?.(n)))throw Error('锁定、隐藏或移除的端点不能建立新连线。');
    if(kind==='branch'&&(ends.length<2||ends.length>maxTargets||new Set(ends).size!==ends.length||ends.includes(a)))throw Error('分支需要两个以上不同终点。');
    const idx=registry(),ctx=geometryContext(),f=frame(a,ctx),g=ends.map(n=>frame(n,ctx));
    if(!f||g.some(x=>!x))throw Error('端点不可见或没有可测量的大小，未写入连接线。');
    const before=current(),paths=root.querySelectorAll(linkSelector),ids=new Set([root.id,...[...root.querySelectorAll('[id]')].map(e=>e.id)]);
    for(const p of paths){idx.used.add(p.getAttribute(fromAttr));idx.used.add(p.getAttribute(toAttr));}
    let serial=1;const addKeys=[],made=[];
    function key(n){
      const k=checkedKey(n,idx);if(k)return k;
      while(idx.used.has('sn-'+serial))serial++;
      const fresh='sn-'+serial++;idx.used.add(fresh);addKeys.push([n,fresh]);return fresh;
    }
    const freshId=prefix=>{let i=1;while(ids.has(prefix+i)||document.getElementById(prefix+i))i++;const z=prefix+i;ids.add(z);return z;};
    const from=key(a),tos=ends.map(key),unit=ctx.unit,styled=kind!=='pair',many=kind==='branch';
    const line={fill:'none',stroke:'#296b56','stroke-width':String(+Math.max(.3,unit*.006).toPrecision(4)),'stroke-linejoin':'round','stroke-linecap':'round'};
    const p=tos.map((to,i)=>el('path',{id:freshId(many?'支线':'连接线'),[flag]:'1',[fromAttr]:from,[toAttr]:to,
      ...(many?{'data-sketch-label-default':'支线 '+(i+1)+' · '+short(ends[i])}:{}),
      ...(styled?{'data-sketch-link-style':'1','data-sketch-route':'orthogonal','data-sketch-head':'arrow','data-sketch-pattern':'solid'}:{fill:'#296b56',stroke:'none'})
    }));
    let node=p[0];
    try{
      if(styled){
        const tip=marker('arrow',made);
        for(const v of p)v.setAttribute('marker-end','url(#'+tip+')');
        if(many){
          node=el('g',{id:freshId('分支连线'),'data-sketch-branch':'1','data-sketch-editor-group':'1',...line});
          node.append(el('path',{'data-sketch-branch-stem':'1','data-sketch-label-default':'共用主干'}),...p);
        }else for(const [k,v] of Object.entries(line))node.setAttribute(k,v);
      }else{
        const d=route(f,g[0],ctx,null);if(!d)throw Error('无法定位这两个端点。');node.setAttribute('d',d);
      }
      for(const [n,k] of addKeys)n.setAttribute(keyAttr,k);
      root.append(node);sync();
      if(p.some(v=>!v.getAttribute('d'))||(many&&!node.querySelector(stemSelector)?.getAttribute('d')))throw Error('无法为当前端点生成直角路径。请调整图形位置。');
      if(root.getElementsByTagName('*').length+1>globalThis.sketchNodeLimit||current().length>svgLimit)throw Error('添加后会超过 SVG 大小或元素上限。');
      snap(before);
    }catch(e){node.remove();made.reverse().forEach(v=>v.remove());for(const [n] of addKeys)n.removeAttribute(keyAttr);sync();throw e;}
    reset();select(node);
    notify(many?'已从「'+short(a)+'」连到 '+ends.length+' 个终点。移动任一图形会重新布线。':
      '已连接「'+short(a)+'」→「'+short(ends[0])+'」。移动任一端，箭头都会跟随。');
  }
  function finishBranch(){
    if(!active||mode!=='branch'||doc!==root||!source)return;
    if(targets.length<2){notify('请先选择至少两个不同终点。');return;}
    try{commit(source,[...targets],'branch');}catch(e){notify(e.message||'无法创建分支。');}
  }
  function pick(raw,keyboard){
    if(!active)return false;
    if(doc!==root){reset();return true;}
    const n=top(raw);
    if(globalThis.sketchObjectPickBlocked?.(raw)||(n&&globalThis.sketchObjectPickBlocked?.(n))){notify('锁定或隐藏的图层不能作为新连线端点。');return true;}
    if(!n){notify('请点一个图形或组；空白处和连接线不能作为端点。');return true;}
    try{
      const idx=registry(); checkedKey(n,idx);
      if(!frame(n,geometryContext()))throw Error('这个对象不可见或没有可测量的大小，请另选一个。');
      if(!source||!root.contains(source)){source=n;targets=[];stateUI();notify(hint.textContent);return true;}
      if(n===source){notify('起点和终点不能是同一个对象。请点另外一个图形或组。');return true;}
      if(mode==='branch'){
        if(targets.includes(n))targets=targets.filter(v=>v!==n);
        else if(targets.length===maxTargets){notify('分支最多 '+maxTargets+' 个终点，重复点击可取消一个。');return true;}
        else targets.push(n);
        stateUI();notify(hint.textContent);return true;
      }
      const toolbar=mode==='orthogonal'?orth:button;
      commit(source,[n],mode);if(keyboard)toolbar.focus({preventScroll:true});
    }catch(e){notify(e.message||'无法创建连接线。');}
    return true;
  }
  function remove(node){
    if(!node||!root.contains(node))return;
    if(source && (node===source||node.contains(source))){source=null;targets=[];stateUI();}
    if(targets.some(t=>node===t||node.contains(t))){targets=targets.filter(t=>node!==t&&!node.contains(t));stateUI();}
    const links=root.querySelectorAll(linkSelector); if(!links.length)return;
    const {owners}=registry(), keys=new Set();
    for(const [k,owner] of owners)if(owner && (owner===node||node.contains(owner)))keys.add(k);
    const labels=[...root.querySelectorAll('text[data-sketch-link-label]')],groups=new Set(),doomed=new Set();
    for(const path of links){
      if(path===node||node.contains(path)||keys.has(path.getAttribute(fromAttr))||keys.has(path.getAttribute(toAttr))){
        const group=branchOf(path);if(group&&!node.contains(group))groups.add(group);
        doomed.add(path);
        for(const t of labels)if(path.id&&t.getAttribute(labelAttr)===path.id)t.remove();
        if(path!==node&&!node.contains(path))path.remove();
      }
    }
    for(const group of groups){
      const elements=[...group.children].filter(n=>!doomed.has(n));
      if(!elements.some(n=>n.matches(linkSelector))){
        elements.filter(n=>n.matches(stemSelector)).forEach(n=>n.remove());
        if(![...group.children].some(n=>!doomed.has(n)))group.remove();
      }
    }
  }
  // Only apply the line-style representation on explicit edit. Markers and text
  // are real SVG elements so exported files do not depend on editor scripts.
  const inspector=document.createElement('fieldset');inspector.id='connector-inspector';inspector.hidden=true;
  inspector.innerHTML='<legend>连接线样式</legend><label>线路<select id="cnx-route"><option value="straight">直线</option><option value="orthogonal">正交折线</option><option value="curve">弯曲弧线</option></select></label><label>端点<select id="cnx-head"><option value="arrow">单向箭头</option><option value="both">双向箭头</option><option value="bar">抑制（T 形平头）</option><option value="none">无线头</option></select></label><label>线型<select id="cnx-pattern"><option value="solid">实线</option><option value="dash">虚线</option></select></label><label>线上文字<input id="cnx-label" maxlength="120" placeholder="例如：照光 · 留空移除"></label><button id="cnx-apply" type="button">应用连线样式</button>';
  $('fields').after(inspector);
  const control=id=>inspector.querySelector('#cnx-'+id);
  const labelNodes=(p)=>p.id?[...root.querySelectorAll('text[data-sketch-link-label]')].filter(t=>t.getAttribute(labelAttr)===p.id):[];
  function inspectorUI(){
    const p=selected;inspector.hidden=!isPathLink(p);if(inspector.hidden)return;
    control('route').disabled=!!branchOf(p);control('head').querySelector('[value=both]').disabled=!!branchOf(p);
    control('route').value=p.getAttribute('data-sketch-route')||'straight';
    control('head').value=p.getAttribute('data-sketch-head')||'arrow';
    control('pattern').value=p.getAttribute('data-sketch-pattern')||'solid';
    control('label').value=labelNodes(p)[0]?.textContent||'';
    inspector.disabled=!!globalThis.sketchObjectIsLocked?.(p);
  }
  new MutationObserver(inspectorUI).observe($('selected'),{childList:true});
  const el=(name,attrs)=>{const n=document.createElementNS(NS,name);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
  function marker(kind,added){
    let lib=root.querySelector(':scope > defs[data-sketch-marker-library="1"]');
    if(!lib){lib=el('defs',{'data-sketch-marker-library':'1'});root.prepend(lib);added.push(lib);}
    const existing=[...lib.children].find(m=>m.localName==='marker'&&m.getAttribute('data-sketch-tip')===kind&&m.id);
    if(existing)return existing.id;
    let serial=1;const used=new Set([root.id,...Array.from(root.querySelectorAll('[id]'),e=>e.id)]);
    while(used.has('sketch-tip-'+kind+'-'+serial))serial++;
    const id='sketch-tip-'+kind+'-'+serial;
    const m=el('marker',{id,'data-sketch-tip':kind,viewBox:'0 0 8 8',markerWidth:'4.5',markerHeight:'4.5',refX:'7',refY:'4',orient:'auto-start-reverse',markerUnits:'strokeWidth',overflow:'visible'});
    m.append(kind==='bar'?el('path',{d:'M7 .3 V7.7',fill:'none',stroke:'context-stroke','stroke-width':'1.5'}):el('path',{d:'M0 0 L8 4 L0 8 L2 4 Z',fill:'context-stroke',stroke:'none'}));
    lib.append(m);added.push(m);return id;
  }
  function applyStyled(path,{mode,head,pattern,caption}){
    if(!isPathLink(path)||globalThis.sketchObjectIsLocked?.(path))throw Error('请选择一条未锁定的连接线。');
    if(!['straight','orthogonal','curve'].includes(mode)||!['arrow','both','bar','none'].includes(head)||!['solid','dash'].includes(pattern))throw Error('请选择支持的路线和线型。');
    if(branchOf(path)&&mode!=='orthogonal')throw Error('分支固定使用直角路由。');
    if(branchOf(path)&&head==='both')throw Error('分支支线可用单向、平头或无线头。');
    caption=String(caption||'').trim();
    if(caption.length>120||/[^\u0009\u000a\u000d\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(caption))throw Error('线上文字最多 120 个可保存为 SVG 的字符。');
    const labels=labelNodes(path);
    if(labels.length>1||(path.id&&[...root.querySelectorAll('[id]')].filter(n=>n.id===path.id).length>1))throw Error('连线或标签编号重复，请先在源码中修正。');
    if(labels.some(t=>globalThis.sketchObjectIsLocked?.(t)))throw Error('线上文字已锁定，请先解锁。');
    if(labels[0]?.childElementCount&&labels[0].textContent!==caption)throw Error('此标签含局部格式，请在文字图层编辑，不要在连线样式中覆盖。');
    const made=[],before=current(),oldPath=path.cloneNode(false),oldLabel=labels[0]?.cloneNode(true),oldParent=labels[0]?.parentNode,oldNext=labels[0]?.nextSibling;
    try{
      if(!path.id){
        let x=1;const ids=new Set([root.id,...Array.from(root.querySelectorAll('[id]'),e=>e.id)]);
        while(ids.has('sketch-line-'+x))x++;path.id='sketch-line-'+x;
      }
      const unit=geometryContext().unit,wasStyled=path.getAttribute('data-sketch-link-style')==='1';
      if(!wasStyled){
        const stroke=getComputedStyle(path).stroke,fill=getComputedStyle(path).fill;
        const color=stroke!=='none'?stroke:fill!=='none'?fill:'#296b56';
        for(const k of ['stroke','fill','stroke-width'])path.style.removeProperty(k);
        path.setAttribute('fill','none');path.setAttribute('stroke',color.includes('url(')?'#296b56':color);
        path.setAttribute('stroke-width',String(+Math.max(.3,unit*.006).toPrecision(4)));path.setAttribute('stroke-linejoin','round');path.setAttribute('stroke-linecap','round');
      }
      for(const [k,v] of [['link-style','1'],['route',mode],['head',head],['pattern',pattern]])path.setAttribute('data-sketch-'+k,v);
      for(const k of ['marker-start','marker-end','stroke-dasharray']){path.style.removeProperty(k);path.removeAttribute(k);}
      if(head!=='none'){
        const id=marker(head==='bar'?'bar':'arrow',made);path.setAttribute('marker-end','url(#'+id+')');
        if(head==='both')path.setAttribute('marker-start','url(#'+id+')');
      }
      if(pattern==='dash'){const w=parseFloat(getComputedStyle(path).strokeWidth)||2;path.setAttribute('stroke-dasharray',(+((w*3.2).toPrecision(4)))+' '+(+((w*2).toPrecision(4))));}
      const prev=labels[0];
      if(caption){
        const t=prev||el('text',{[labelAttr]:path.id,'data-sketch-label-default':'线上文字','font-size':String(+Math.max(1,unit*.026).toPrecision(4)),dy:'-0.5em','text-anchor':'middle','font-family':'sans-serif',fill:'#21463a'});
        if(!prev){path.after(t);made.push(t);}if(t.textContent!==caption)t.textContent=caption;
      }else prev?.remove();
      sync();
      if(root.getElementsByTagName('*').length+1>globalThis.sketchNodeLimit||current().length>svgLimit)throw Error('当前画布已达到文件或元素上限。');
      snap(before);select(path);inspectorUI();return true;
    }catch(e){
      made.reverse().forEach(n=>n.remove());
      for(const att of [...path.attributes])path.removeAttributeNode(att);
      for(const att of oldPath.attributes)path.setAttributeNS(att.namespaceURI,att.name,att.value);
      if(oldLabel&&oldParent){labels[0].remove();oldParent.insertBefore(oldLabel,oldNext?.parentNode===oldParent?oldNext:null);}
      inspectorUI();throw e;
    }
  }
  control('apply').onclick=()=>{try{applyStyled(selected,{mode:control('route').value,head:control('head').value,pattern:control('pattern').value,caption:control('label').value});notify('连线样式已更新。移动端点时，线路和文字会一起跟随。');}catch(e){notify(e.message);}};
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
  window.addEventListener('keydown',e=>{
    if(!active||document.querySelector('dialog[open]'))return;
    if(e.key==='Escape'){intercept(e);reset();notify('已取消连接，画布没有改动。');}
    if(e.key==='Enter'&&mode==='branch'&&targets.length>=2&&(!e.target?.closest?.('button,input,textarea,select,[contenteditable]')||e.target===branch||e.target?.closest?.('#layers button'))){
      intercept(e);finishBranch();
    }
  },true);
  globalThis.sketchIsConnector=isLink;globalThis.sketchConnectorActive=()=>active;
  globalThis.sketchIsBranchStem=n=>!!(n?.matches?.(stemSelector)&&branchOf(n));
  globalThis.sketchConnectorReset=reset;globalThis.sketchConnectorLayerPick=(n,e)=>pick(n,e?.detail===0);
  globalThis.sketchConnectorRemove=remove;globalThis.sketchSyncConnectors=sync;
  stateUI(); sync();
})();
