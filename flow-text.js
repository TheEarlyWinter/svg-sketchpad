/* Text ↔ flow diagram. Local deterministic parser/layout, no model or network.
   Uses ordinary editable SVG groups, visible text, native endpoint keys and paths. */
;(()=>{
'use strict';
const NSU='http://www.w3.org/2000/svg',lim={nodes:32,edges:64,label:80,steps:90,chars:6000},keyA='data-sketch-node',fromA='data-sketch-from',toA='data-sketch-to',conn='data-sketch-connector',tagA='data-sketch-flow-node',lblA='data-sketch-link-label';
const err=s=>{throw Error(s);},xmlOut=r=>new XMLSerializer().serializeToString(r);
const clean=s=>String(s).normalize('NFC').replace(/\s+/gu,' ').trim();
const attr=(n,obj)=>{for(const [k,v] of Object.entries(obj))n.setAttribute(k,String(v));return n;};
const make=(tag,attrs,text)=>{const n=attr(document.createElementNS(NSU,tag),attrs||{});if(text!==undefined)n.textContent=text;return n;};
const key=(a,b)=>String(a)+':'+String(b);
function parse(src){
  if(typeof src!=='string'||src.length>lim.chars)err('最多输入 '+lim.chars+' 个字符。');
  if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(src))err('文本含不可见控制字符。');
  const lines=src.split(/\r?\n/).map((t,i)=>({t:t.trim(),i:i+1})).filter(l=>l.t);
  if(!lines.length||lines.length>lim.steps)err('请输入 1 至 '+lim.steps+' 行流程文本。');
  // A complete numbered list is an explicit sequence. Plain unlabeled lines, on the other
  // hand, remain independent vertices: we never invent dependencies from reading order.
  const numbered=lines.map(({t})=>/^([1-9]\d?)[.．、)）]\s*(.+)$/u.exec(t));
  if(lines.length>1&&numbered.every((m,i)=>m&&Number(m[1])===i+1)&&numbered.every(m=>!/(?:->|→|\||｜|-\[)/.test(m[2]))){
    const seen=new Set();const names=numbered.map(m=>clean(m[2]));
    if(names.some(s=>!s||Array.from(s).length>lim.label||seen.has(s)||(seen.add(s),false)))err('编号步骤须使用不同、非空且不超过 80 字的名称。');
    if(names.length>lim.nodes)err('最多 '+lim.nodes+' 个不同节点。');
    return {nodes:names,edges:names.slice(1).map((_,i)=>({from:i,to:i+1,label:''}))};
  }
  const nodes=[],edges=[],ids=new Map(),edgeIndex=new Map();
  function ident(s,where){const text=clean(s);if(!text||[...text].length>lim.label)err(where+'节点名须为 1–'+lim.label+' 个字符。');
    if(!ids.has(text)){if(nodes.length>=lim.nodes)err('最多 '+lim.nodes+' 个不同节点。');ids.set(text,nodes.length);nodes.push(text);}return ids.get(text);}
  for(const {t,i} of lines){
    let pos=0,chunk='',group=[],previous=null,via='',quoted=false;const where='第 '+i+' 行：';
    function flushNode(){if(!chunk.trim())err(where+'箭头或分支符两侧不能留空。');const id=ident(chunk,where);if(!group.includes(id))group.push(id);chunk='';}
    function flushGroup(){flushNode();if(previous)for(const a of previous)for(const b of group){
        if(a===b)err(where+'不能从节点直接连接到它自己。');const k=key(a,b),old=edgeIndex.get(k);
        if(old){if(via&&old.label&&via!==old.label)err(where+'同一条连接有两种标签。');if(via)old.label=via;continue;}
        if(edges.length>=lim.edges)err('最多 '+lim.edges+' 条连接。');const e={from:a,to:b,label:via};edges.push(e);edgeIndex.set(k,e);
      }previous=group;group=[];}
    while(pos<t.length){
      const ch=t[pos];if(ch==='"'){if(quoted&&t[pos+1]==='"'){chunk+='"';pos+=2;continue;}quoted=!quoted;pos++;continue;}
      if(!quoted){
        if(ch==='|'||ch==='｜'){flushNode();pos++;continue;}
        let step=0,label='';
        if(t.startsWith('->',pos)){step=2;}else if(ch==='→'){step=1;}else if(t.startsWith('-[',pos)){
          const e=t.indexOf(']->',pos+2);if(e<0)err(where+'连线标签写作 -[条件]->。');label=clean(t.slice(pos+2,e));if(!label||Array.from(label).length>32)err(where+'连线标签须为 1–32 个字符。');step=e+3-pos;
        }
        if(step){flushGroup();via=label;pos+=step;continue;}
      }
      chunk+=ch;pos++;
    }
    if(quoted)err(where+'双引号没有闭合。');flushGroup();
  }
  return {nodes,edges};
}
function ranks(graph){
  /* Condense strongly connected components before assigning DAG ranks: a loop must
     not push all following nodes into one artificial final column. */
  const n=graph.nodes.length,adj=Array.from({length:n},()=>[]);
  graph.edges.forEach(({from,to})=>adj[from].push(to));
  let order=0;const stack=[],on=new Set(),num=Array(n).fill(-1),low=Array(n).fill(-1),groups=[],comp=Array(n).fill(-1);
  function visit(v){num[v]=low[v]=order++;stack.push(v);on.add(v);
    for(const w of adj[v]){if(num[w]===-1){visit(w);low[v]=Math.min(low[v],low[w]);}else if(on.has(w))low[v]=Math.min(low[v],num[w]);}
    if(num[v]===low[v]){const g=[];let w;do{w=stack.pop();on.delete(w);comp[w]=groups.length;g.push(w);}while(w!==v);groups.push(g.sort((a,b)=>a-b));}}
  for(let v=0;v<n;v++)if(num[v]===-1)visit(v);
  const dag=groups.map(()=>new Set()),degree=groups.map(()=>0),level=groups.map(()=>0);
  graph.edges.forEach(({from,to})=>{const a=comp[from],b=comp[to];if(a!==b&&!dag[a].has(b)){dag[a].add(b);degree[b]++;}});
  const queue=groups.map((_,i)=>i).filter(i=>degree[i]===0);
  while(queue.length){const a=queue.shift();for(const b of dag[a]){level[b]=Math.max(level[b],level[a]+1);if(--degree[b]===0)queue.push(b);}}
  const lanes=[];for(let i=0;i<n;i++){const rank=level[comp[i]];(lanes[rank]||(lanes[rank]=[])).push(i);}
  return {lanes,cycles:groups.filter(g=>g.length>1),comp};
}
function drawLayout(graph,dir){
  const ctx=document.createElement('canvas').getContext('2d');ctx.font='600 17px "Segoe UI","Microsoft YaHei",sans-serif';
  const wrap=s=>{let lines=[],line='';for(const ch of Array.from(s)){if(line&&ctx.measureText(line+ch).width>200){lines.push(line);line='';}line+=ch;}if(line)lines.push(line);return lines;};
  const lines=graph.nodes.map(wrap),w=Math.max(140,Math.ceil(Math.max(...lines.flat().map(l=>ctx.measureText(l).width)))+34),h=Math.max(62,Math.max(...lines.map(l=>l.length))*23+26);
  const {lanes,cycles,comp}=ranks(graph), maxRows=Math.max(...lanes.map(row=>row.length)),wide=dir!=='TB',inX=wide?108:38,inY=wide?35:84,pad=38;
  const ww=pad*2+(wide?lanes.length:maxRows)*w+((wide?lanes.length:maxRows)-1)*inX, hh=pad*2+(wide?maxRows:lanes.length)*h+((wide?maxRows:lanes.length)-1)*inY;
  const nodes=[];lanes.forEach((row,r)=>row.forEach((idx,i)=>{let x,y;
    if(wide){x=pad+r*(w+inX);y=pad+((maxRows-row.length)/2+i)*(h+inY);}
    else{x=pad+((maxRows-row.length)/2+i)*(w+inX);y=pad+r*(h+inY);}
    nodes[idx]={x,y,w,h,lines:lines[idx],level:r};}));
  return {width:ww,height:hh,nodes,cycles,comp};
}
function geometry(r){const b=r.viewBox.baseVal;return b&&b.width>0&&b.height>0?{x:b.x,y:b.y,w:b.width,h:b.height}:{x:0,y:0,w:svgIntrinsicLength(r.getAttribute('width'))||760,h:svgIntrinsicLength(r.getAttribute('height'))||460};}
function figure(src,options={}){
  const graph=parse(src),direction=options.direction==='TB'?'TB':'LR',mode=options.mode==='new'?'new':'append',layout=drawLayout(graph,direction);
  const before=current(),r=mode==='new'?make('svg'):cleaned(before).r;if(mode==='new')r.setAttributeNS('http://www.w3.org/2000/xmlns/','xmlns',NSU);
  if(mode==='append'&&r.getAttribute('data-sketch-locked')==='1')err('当前整张画布已锁定，不能追加。');
  const old=geometry(r);let dx=0,dy=0,ww=layout.width,hh=layout.height,minX=0,minY=0;
  const notes=[];if(mode==='append'){
    const hasObjects=[...r.children].some(n=>['g','path','rect','line','polygon','polyline','circle','ellipse','use','image','text'].includes(n.localName));
    dx=minX=old.x;dy=old.y+(hasObjects?old.h+20:0);minY=old.y;
    ww=Math.max(old.w,layout.width);hh=Math.max(old.h,dy-minY+layout.height);
    if(ww>old.w||hh>old.h){
      for(const n of [r,...r.querySelectorAll('*')])if([...n.attributes].some(a=>['x','y','width','height','rx','ry','cx','cy','r','font-size','stroke-width'].includes(a.localName)&&a.value.includes('%'))){
        notes.push('原图含百分比尺寸；扩展画布可能改变相对排布，请核对预览，或改用「单独生成」。');break;}
    }
  }
  if(ww>100000||hh>100000)err('合并会超出画布尺寸上限，请选「单独生成」。');
  r.setAttribute('viewBox',[minX,minY,ww,hh].join(' '));
  if(mode==='new'||ww!==old.w)r.setAttribute('width',String(ww));
  if(mode==='new'||hh!==old.h)r.setAttribute('height',String(hh));
  const used=new Set([...r.querySelectorAll('[id]')].map(n=>n.id)),ks=new Set();
  for(const n of r.querySelectorAll('*'))for(const k of [keyA,fromA,toA])if(n.hasAttribute(k))ks.add(n.getAttribute(k));
  let ki=1;const newK=()=>{while(ks.has('sn-'+ki))ki++;const k='sn-'+ki++;ks.add(k);return k;};
  const newId=base=>{let id=base,i=2;while(used.has(id))id=base+'_'+(i++);used.add(id);return id;};
  const nodeKeys=graph.nodes.map(()=>newK()),paths=[],labels=[],groups=[];
  const palette=[['#dcf0e5','#3f7b61'],['#e1ecf8','#587aab'],['#fae9ce','#9c7438'],['#ece5f5','#88659f']];
  let marker='';if(graph.edges.length){
    const defs=make('defs');marker=newId('flow_arrowhead');const m=make('marker',{id:marker,viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:7,markerHeight:7,orient:'auto-start-reverse',markerUnits:'strokeWidth'});
    m.append(make('path',{d:'M 0 0 L 10 5 L 0 10 z',fill:'#447961'}));defs.append(m);r.append(defs);
  }
  graph.edges.forEach((e,i)=>{
    const id=newId('flow_link_'+(i+1)),cycle=layout.comp[e.from]===layout.comp[e.to];
    const p=make('path',{id,[conn]:'1',[fromA]:nodeKeys[e.from],[toA]:nodeKeys[e.to],'data-sketch-link-style':'1','data-sketch-route':cycle?'curve':'orthogonal','data-sketch-head':'arrow',fill:'none',stroke:'#447961','stroke-width':2,'marker-end':'url(#'+marker+')','stroke-linecap':'round','stroke-linejoin':'round'});
    paths.push(p);if(e.label){const t=make('text',{id:newId('flow_note_'+(i+1)),[lblA]:id,'text-anchor':'middle','font-family':'sans-serif','font-size':13,fill:'#315843',dy:'-0.55em','paint-order':'stroke','stroke':'#ffffff','stroke-width':3,'stroke-linejoin':'round'},e.label);labels.push(t);}
  });
  graph.nodes.forEach((name,i)=>{
    const box=layout.nodes[i],x=dx+box.x,y=dy+box.y,c=palette[box.level%palette.length];
    const g=make('g',{id:newId('flow_node_'+(i+1)),[keyA]:nodeKeys[i],[tagA]:'1','data-sketch-label':cleanLayerName(name)});
    g.append(make('rect',{x,y,width:box.w,height:box.h,rx:12,fill:c[0],stroke:c[1],'stroke-width':1.8}));
    const cy=y+box.h/2,cx=x+box.w/2,startY=cy-(box.lines.length-1)*11.5+6;
    const t=make('text',{x:cx,y:startY,'font-family':'Segoe UI, Microsoft YaHei, sans-serif','font-weight':600,'font-size':17,'text-anchor':'middle',fill:'#22392f'});
    if(box.lines.length===1){g.setAttribute('data-sketch-caption-group','1');g.setAttribute('data-sketch-editor-group','1');t.setAttribute('data-sketch-caption','1');t.setAttribute('dominant-baseline','central');t.setAttribute('y',String(cy));t.textContent=name;}
    else box.lines.forEach((l,j)=>t.append(make('tspan',{x:cx,y:startY+23*j},l)));
    g.append(t);groups.push(g);
  });
  r.append(...paths,...groups,...labels);if(r.querySelectorAll('*').length+1>globalThis.sketchNodeLimit)err('会超过图元上限，请用单独画布。');
  if(paths.length){
    const host=document.createElement('div');Object.assign(host.style,{position:'fixed',left:'-20000px',top:'0',opacity:'0',pointerEvents:'none',width:ww+'px',height:hh+'px'});host.inert=true;host.setAttribute('aria-hidden','true');
    host.attachShadow({mode:'closed'}).append(r);document.body.append(host);
    try{if(!globalThis.sketchRouteOn)err('连接线模块不可用。');globalThis.sketchRouteOn(r);if(paths.some(p=>!p.getAttribute('d')))err('连接线端点无法测量。');}
    finally{r.remove();host.remove();}
  }
  const after=xmlOut(r);if(after.length>svgLimit||new Blob([after]).size>svgLimit)err('会超过文件大小上限，请用单独画布。');
  if(layout.cycles.length)notes.push('含 '+layout.cycles.length+' 个循环区域；反馈连接用弧线表示。');
  return {ok:true,before,after,nodes:graph.nodes.length,edges:graph.edges.length,notes,mode};
}
const excluded='defs,clipPath,mask,marker,pattern,filter,symbol';
const visible=(n,r)=>{if(n.closest(excluded))return false;for(let t=n;t;t=t.parentElement){const opacity=t.style.opacity||t.getAttribute('opacity');if(t.getAttribute('display')==='none'||['hidden','collapse'].includes(t.getAttribute('visibility'))||t.style.display==='none'||['hidden','collapse'].includes(t.style.visibility)||(opacity!==null&&opacity!==''&&Number(opacity)===0))return false;if(t===r)break;}return true;};
const safeName=s=>clean(s||'').slice(0,120);
function outline(r=root){
 if(!r)err('没有打开 SVG。');
 const vertices=[],map=new Map(),registered=new Map(),duplicates=new Set(),edges=[],warnings=[],seen=new Set(),byName=new Map(),maxN=200,maxE=320;
 let excess=false,unresolved=0,unclear=0;
 const gather=n=>{
   if(n.localName==='text')return safeName(n.textContent);
   const t=[...n.querySelectorAll('text')].filter(x=>!x.hasAttribute(lblA)&&visible(x,r)).slice(0,4).map(x=>safeName(x.textContent)).filter(Boolean);
   return t.join(' · ')||safeName(n.getAttribute('aria-label')||n.getAttribute('data-sketch-label')||n.querySelector(':scope > title')?.textContent||n.id);
 };
 const rect=n=>{try{const b=n.getBoundingClientRect();return Number.isFinite(b.x)&&b.width>0&&b.height>0?b:null;}catch{return null;}};
 function add(n,nm){
   if(map.has(n))return map.get(n);
   nm=safeName(nm||gather(n));if(!nm)return null;if(vertices.length>=maxN){excess=true;return null;}
   const count=(byName.get(nm)||0)+1;byName.set(nm,count);
   const v={i:vertices.length,node:n,name:nm+(count>1?'（'+count+'）':''),box:rect(n)};
   vertices.push(v);map.set(n,v);return v;
 }
 const holder=n=>{for(let x=n;x&&x!==r;x=x.parentElement)if(map.has(x))return map.get(x);return null;};
 const rawNames=[...r.querySelectorAll('['+keyA+']')].filter(n=>visible(n,r));
 rawNames.forEach(n=>{const v=add(n,gather(n)||'未命名节点 '+(vertices.length+1)),k=n.getAttribute(keyA);if(!v)return;if(registered.has(k)){duplicates.add(k);registered.delete(k);}else if(!duplicates.has(k))registered.set(k,v);});
 const native=[...r.querySelectorAll('path[data-sketch-connector="1"]')].filter(p=>visible(p,r)),rawPaths=new Set(native);
 const labels=new Map();for(const t of r.querySelectorAll('text['+lblA+']'))if(visible(t,r))labels.set(t.getAttribute(lblA),safeName(t.textContent));
 function edge(a,b,head,label,inferred){
   if(!a||!b||a===b)return false;const id=[a.i,b.i,head,label,inferred].join(':');if(seen.has(id))return true;
   if(edges.length>=maxE){excess=true;return true;}seen.add(id);edges.push({from:a.i,to:b.i,head,label,inferred});return true;
 }
 native.forEach(p=>{if(!edge(registered.get(p.getAttribute(fromA)),registered.get(p.getAttribute(toA)),p.getAttribute('data-sketch-head')||'arrow',labels.get(p.id)||'',false))unresolved++;});
 // For conventional imported arrows, infer only if BOTH endpoints lie at uniquely identifiable
 // labelled boxes. Never guess a direction from blob shapes or anonymous freehand strokes.
 const arrows=[...r.querySelectorAll('path,line,polyline')].filter(p=>!rawPaths.has(p)&&visible(p,r)).map(p=>{
   const st=p.isConnected?getComputedStyle(p):null;const exists=v=>!!v&&v!=='none';
   const plainStroke=exists(st?.stroke)||exists(p.getAttribute('stroke'));
   const bare=plainStroke&&(p.localName==='line'||p.localName==='polyline'||(p.localName==='path'&&!/[zZ]/.test(p.getAttribute('d')||'')&&(st?.fill==='none'||p.getAttribute('fill')==='none')));
   return {p,bare,start:exists(st?.markerStart)||exists(p.getAttribute('marker-start')),end:exists(st?.markerEnd)||exists(p.getAttribute('marker-end'))};
 }).filter(a=>a.start||a.end||a.bare);
 if(arrows.length||r.querySelector('g,rect,circle,ellipse,polygon')){
    for(const g of r.querySelectorAll('g')){
      if(holder(g)||!visible(g,r)||g.querySelector('['+keyA+']'))continue;
      if([...g.children].some(n=>n.localName==='text'&&!n.hasAttribute(lblA))&&[...g.children].some(n=>['rect','ellipse','circle','polygon','path'].includes(n.localName)))add(g);
    }
    const unboxed=[...r.querySelectorAll('rect,circle,ellipse,polygon')].filter(n=>!holder(n)&&visible(n,r)).slice(0,600).map(node=>({node,b:rect(node),texts:[]})).filter(o=>o.b);
    const texts=[...r.querySelectorAll('text')].filter(t=>!holder(t)&&!t.hasAttribute(lblA)&&visible(t,r));
    for(const t of texts.slice(0,600)){
      const b=rect(t);if(!b)continue;const x=b.x+b.width/2,y=b.y+b.height/2;
      const hit=unboxed.filter(({b})=>x>=b.left&&x<=b.right&&y>=b.top&&y<=b.bottom).sort((a,b)=>a.b.width*a.b.height-b.b.width*b.b.height);
      if(hit.length&&(!hit[1]||hit[0].b.width*hit[0].b.height<hit[1].b.width*hit[1].b.height*.85))hit[0].texts.push(safeName(t.textContent));
    }
    for(const q of unboxed)if(q.texts.length)add(q.node,q.texts.filter(Boolean).slice(0,4).join(' · '));
    const rootBox=rect(r),threshold=Math.max(4,Math.min(24,Math.min(rootBox?.width||500,rootBox?.height||350)*.045));
    const near=pt=>{
      const hits=[];for(const v of vertices)if(v.box){const b=v.box,dx=Math.max(b.left-pt.x,0,pt.x-b.right),dy=Math.max(b.top-pt.y,0,pt.y-b.bottom),d=Math.hypot(dx,dy);if(d<=threshold)hits.push({v,d});}
      hits.sort((a,b)=>a.d-b.d);return hits.length&&(!hits[1]||hits[1].d-hits[0].d>Math.max(1,threshold*.15))?hits[0].v:null;
    };
    for(const {p,start,end} of arrows.slice(0,maxE)){
      try{const len=p.getTotalLength(),m=p.getScreenCTM();if(!m||!len){unclear++;continue;}
        const a=near(p.getPointAtLength(0).matrixTransform(m)),b=near(p.getPointAtLength(len).matrixTransform(m));
        if(!edge(start&&!end?b:a,start&&!end?a:b,start&&end?'both':!start&&!end?'none':'arrow',labels.get(p.id)||'',true))unclear++;
      }catch{unclear++;}
    }
    if(arrows.length>maxE)excess=true;
 }
 const ebox=edges.filter(e=>!e.inferred),pred=edges.filter(e=>e.inferred),ins=vertices.map(()=>0),outs=vertices.map(()=>0),ad=vertices.map(()=>new Set()),incoming=vertices.map(()=>new Set()),touched=new Set();
 for(const e of edges){
   touched.add(e.from);touched.add(e.to);
   if(e.head==='none'||e.head==='both')continue;
   ins[e.to]++;outs[e.from]++;ad[e.from].add(e.to);incoming[e.to].add(e.from);
 }
 const names=is=>is.map(i=>vertices[i].name).join('、'),starters=vertices.filter(v=>outs[v.i]&&!ins[v.i]).map(v=>v.i),ends=vertices.filter(v=>ins[v.i]&&!outs[v.i]).map(v=>v.i);
 const fmt=e=>vertices[e.from].name+' '+({both:'↔',bar:'⊣',none:'—'}[e.head]||'→')+' '+vertices[e.to].name+(e.label?'（'+e.label+'）':'');
 const parts=[];if(ebox.length)parts.push('已绑定的连接：\n'+ebox.map(e=>'• '+fmt(e)).join('\n'));
 if(pred.length)parts.push('按线段或箭头位置推测的连接（请核对；— 表示方向未知）：\n'+pred.map(e=>'• '+fmt(e)).join('\n'));
 const alone=vertices.filter(v=>!touched.has(v.i)).map(v=>v.i);if(alone.length)parts.push('未找到连接的节点：'+names(alone));
 if(!vertices.length&&!edges.length){
   const words=[...r.querySelectorAll('text')].filter(n=>visible(n,r)&&!n.hasAttribute(lblA)).map(n=>safeName(n.textContent)).filter(Boolean).slice(0,12);
   parts.push(words.length?'图中文字：'+[...new Set(words)].join('；'):'图中未找到可读取的节点文字。');
 }
 if(duplicates.size)warnings.push('有重复端点编号，不据此推断关系。');
 if(unresolved)warnings.push(unresolved+' 条原生连线的端点缺失或不唯一，未纳入。');
 if(unclear)warnings.push(unclear+' 条普通线段或箭头的端点不明确，未纳入。');
 if(excess)warnings.push('图过大，大纲最多展示 '+maxN+' 个节点、'+maxE+' 条关系。');
 let caption='';
 if(!edges.length){
   caption=vertices.length?'图中标出了'+names(vertices.slice(0,6).map(v=>v.i))+'，未找到可确认的节点关系。':'未识别出可确认的节点与连接，不据此编写流程结论。';
 }else{
   const branches=vertices.filter(v=>ad[v.i].size>1),joins=vertices.filter(v=>incoming[v.i].size>1);
   if(starters.length&&ends.length&&starters.length<=3&&ends.length<=3)caption='流程由'+names(starters)+'开始，终点为'+names(ends)+'。';
   else caption='图中绘有 '+vertices.length+' 个节点和 '+edges.length+' 条连接。';
   if(branches.length){const v=branches[0];caption+=v.name+'分别连向'+names([...ad[v.i]].slice(0,6))+'。';}
   if(joins.length){const v=joins[0];caption+=names([...incoming[v.i]].slice(0,6))+'汇入'+v.name+'。';}
   if(!branches.length&&!joins.length){
     const e=edges[0];
     if(starters.length===1&&ends.length===1&&edges.length<=8&&edges.every(q=>q.head!=='both'&&q.head!=='none')){
       const chain=[],s=new Set();let i=starters[0];while(i!==undefined&&!s.has(i)){s.add(i);chain.push(vertices[i].name);i=[...ad[i]][0];}
       if(chain.length===touched.size)caption='流程依次为：'+chain.join(' → ')+'。';else caption+='例如：'+fmt(e)+'。';
     }else caption+='例如：'+fmt(e)+'。';
   }
   if(pred.length)caption+='其中 '+pred.length+' 条关系按线段或箭头位置推测，需核对。';
 }
 return {nodes:vertices.map(x=>x.name),edges:edges.map(e=>({...e,from:vertices[e.from].name,to:vertices[e.to].name})),outline:parts.join('\n\n'),caption,warnings};
}
function safe(fn){try{return fn();}catch(e){return {ok:false,error:String(e.message||e)};}}
globalThis.sketchFlowText=Object.freeze({parse,preview:(s,o)=>safe(()=>figure(s,o)),outline:()=>outline(root)});
const launch=document.createElement('button');launch.type='button';launch.id='flow-text';launch.textContent='文字 ⇄ 流程图';launch.title='离线自动排布：从步骤生成流程图，或从现有连线提取图注';
(document.querySelector('header nav')||document.body).append(launch);
const dlg=document.createElement('dialog');dlg.id='flow-text-dialog';dlg.setAttribute('aria-labelledby','ft-title');
dlg.innerHTML=[
 '<div class="ft-head"><div><small>离线流程工具</small><h2 id="ft-title">文字 ⇄ 流程图</h2></div><button type="button" id="ft-close">关闭</button></div>',
 '<div class="ft-tabs" role="group" aria-label="转换方向"><button type="button" id="ft-compose" aria-pressed="true">文字生成图</button><button type="button" id="ft-describe" aria-pressed="false">从画布提取图注</button></div>',
 '<div class="ft-body"><section id="ft-form"><label for="ft-input"><b>写下步骤和关系</b></label><p class="ft-tip">一行一条路径；也支持 1.、2.、3. 的连续编号步骤。相同名称共用一个节点。分支用 <code>|</code>，连线说明写成 <code>A -[条件]-&gt; B</code>。只在本机排版，不会补写你没给的步骤。</p>',
 '<textarea id="ft-input" rows="4" placeholder="制样 -&gt; 表征 -&gt; 分析" spellcheck="false"></textarea><div class="ft-row"><button type="button" id="ft-sample">填入分支示例</button><small>最多 32 个节点、64 条连线</small></div>',
 '<div class="ft-row"><label for="ft-direction">方向 <select id="ft-direction"><option value="LR">从左到右</option><option value="TB">从上到下</option></select></label>',
 '<label for="ft-mode">放置 <select id="ft-mode"><option value="append">追加到现图下方</option><option value="new">单独生成，可撤销回原图</option></select></label><button type="button" id="ft-preview">预览排布</button></div>',
 '<figure id="ft-figure" hidden><img id="ft-image" alt="SVG 生成结果预览"><figcaption id="ft-stats"></figcaption></figure></section>',
 '<section id="ft-out" hidden><p>从当前画布的可见文字和连接生成，不把箭头解释成科学结论。普通 SVG 中按位置推测的关系会单独标明。</p>',
 '<label for="ft-caption"><b>图注草稿</b></label><textarea readonly id="ft-caption" rows="3"></textarea><label for="ft-outline"><b>关系大纲</b></label><textarea readonly id="ft-outline" rows="6"></textarea>',
 '<p id="ft-notes"></p><div class="ft-row"><button type="button" id="ft-copy">复制图注和大纲</button><button type="button" id="ft-save">下载文本</button></div></section>',
 '<p id="ft-info" role="status" aria-live="polite"></p></div>',
 '<footer><small id="ft-footnote">预览不改画布；确认后可一步撤销。</small><button type="button" id="ft-commit" class="primary" disabled>应用到画布</button></footer>'].join('');
document.body.append(dlg);
const ui=id=>dlg.querySelector('#ft-'+id),say=(v,failed=false)=>{ui('info').textContent=v;ui('info').classList.toggle('ft-error',failed);};
let seen=null,openRoot=null,openSource='',url=null,report=null;
ui('input').maxLength=lim.chars+1;
const invalidate=()=>{seen=null;ui('commit').disabled=true;ui('figure').hidden=true;ui('image').removeAttribute('src');if(url)URL.revokeObjectURL(url);url=null;};
const unchanged=()=>{if(root!==openRoot||current()!==openSource)err('画布已改变，请关闭并重新打开流程工具。');};
const options=()=>({direction:ui('direction').value,mode:ui('mode').value});
const sig=()=>JSON.stringify([ui('input').value,ui('direction').value,ui('mode').value]);
function preview(){invalidate();try{unchanged();const result=figure(ui('input').value,options());
 seen={...result,key:sig()};url=URL.createObjectURL(new Blob([result.after],{type:'image/svg+xml;charset=utf-8'}));
 ui('image').src=url;ui('figure').hidden=false;ui('stats').textContent=result.nodes+' 个可编辑节点 · '+result.edges+' 条随动连接 · '+(result.mode==='new'?'单独生成':'追加保留原图');
 ui('commit').disabled=false;say(result.notes.join(' ')||'预览已就绪，画布还没变。');}catch(e){say(e.message,true);}}
function show(out){
 invalidate();report=null;ui('form').hidden=out;ui('out').hidden=!out;ui('commit').hidden=out;ui('footnote').textContent=out?'只读取当前图，不更改任何图元。':'预览不改画布；确认后可一步撤销。';
 ui('compose').setAttribute('aria-pressed',String(!out));ui('describe').setAttribute('aria-pressed',String(out));say('');
 if(out){try{unchanged();report=outline();ui('caption').value=report.caption;ui('outline').value=report.outline;ui('notes').textContent=report.warnings.join(' ');say('已从当前画布读取 '+report.nodes.length+' 个节点、'+report.edges.length+' 条关系。');}catch(e){ui('caption').value='';ui('outline').value='';ui('notes').textContent='';say(e.message,true);}}
}
launch.addEventListener('click',()=>{if(!root)return;openRoot=root;openSource=current();show(false);dlg.showModal();});
ui('close').onclick=()=>dlg.close();dlg.addEventListener('close',()=>{invalidate();report=null;openRoot=null;openSource='';});
ui('compose').onclick=()=>show(false);ui('describe').onclick=()=>show(true);
ui('sample').onclick=()=>{ui('input').value='样品制备 -> 光照组 | 对照组\n光照组 -[照光]-> 性能测量\n对照组 -[避光]-> 性能测量\n性能测量 -> 比较结果';invalidate();say('示例已填好；点「预览排布」查看分支和汇合。');};
['input','direction','mode'].forEach((id,i)=>ui(id).addEventListener(i===0?'input':'change',()=>{invalidate();say('设置已改变，请重新预览。');}));
ui('preview').onclick=preview;
ui('commit').onclick=()=>{try{
 unchanged();if(!seen||seen.key!==sig()||seen.before!==current())err('方案已变化，请重新预览。');
 const baked=cleaned(seen.after);if(baked.stripped)err('静态 SVG 复检没有通过，未写入。');
 install(seen.after,base,true,baked);notify('生成 '+seen.nodes+' 个节点、'+seen.edges+' 条连线，可一次撤销。');dlg.close();
}catch(e){invalidate();say(e.message,true);}};
const reportText=()=>{unchanged();if(!report)err('请先提取当前图注。');return '图注草稿\n'+report.caption+'\n\n关系大纲\n'+report.outline+(report.warnings.length?'\n\n说明\n'+report.warnings.join('\n'):'')+'\n';};
ui('copy').onclick=async()=>{try{const s=reportText();if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(s);else err('浏览器不支持剪贴板，请用「下载文本」或手动复制。');say('已复制图注和关系大纲。');}catch(e){say('复制未完成。可直接选择文字或使用「下载文本」。',true);}};
ui('save').onclick=()=>{try{save(new Blob([reportText()],{type:'text/plain;charset=utf-8'}),'txt','流程图注与关系大纲.txt');say('已交给下载。');}catch(e){say(e.message,true);}};
})();
