/* Off-screen measuring uses pixels only to find paint bounds. SVG and PDF never use that bitmap as artwork. */
;(() => {
 'use strict';
 const svg=tag=>document.createElementNS(NS,tag), box=(x,y,w,h)=>({x,y,w,h});
 const all=n=>[n,...n.querySelectorAll('*')], mark='[data-sketch-overlay],[data-editor-only]';
 const refs=/url\(\s*(['"]?)#([^'")\s]+)\1\s*\)/gi,refGroup='defs,marker,clipPath,mask,pattern,symbol,filter';
 const finite=(...v)=>v.every(Number.isFinite);
 function sceneSize(){
   const v=root.viewBox.baseVal,r=root.getBoundingClientRect(), w=svgIntrinsicLength(root.getAttribute('width'))||v.width||r.width,h=svgIntrinsicLength(root.getAttribute('height'))||v.height||r.height;
   if(!finite(w,h)||w<=0||h<=0)throw Error('图稿没有可用尺寸。');
   return {w,h};
 }
 function clean(clone){
   clone.querySelectorAll(mark).forEach(n=>n.remove());
   for(const n of [clone,...clone.querySelectorAll('[data-sketch-select]')])n.removeAttribute('data-sketch-select');
   return clone;
 }
 function members(){
   const multi=globalThis.sketchLayoutMembers?.()||[];
   const selectedNodes=(multi.length>1?multi:selected?[selected]:multi).filter(n=>n!==root&&root.contains(n)&&!n.closest(refGroup));
   const picked=new Set(selectedNodes.map(n=>n.localName==='tspan'?n.closest('text'):n).filter(Boolean));
   return [...picked].filter(n=>![...picked].some(p=>p!==n&&p.contains(n)));
 }
 // Keep selected subtrees + their original ancestor shells. Dependencies may live outside <defs>.
 function isolated(nodes) {
   const want=new Set(nodes), spine=new Set(), ids=new Map(), retained=new Map(), work=[];
   const lineIDs=new Set(nodes.flatMap(n=>[n,...n.querySelectorAll('[data-sketch-connector]')]).filter(n=>n.hasAttribute('data-sketch-connector')&&n.id).map(n=>n.id));
   if(lineIDs.size)for(const t of root.querySelectorAll('text[data-sketch-link-label]'))if(lineIDs.has(t.getAttribute('data-sketch-link-label')))want.add(t);
   for(const n of want)for(let a=n.parentElement;a&&a!==root;a=a.parentElement)spine.add(a);
   for(const n of root.querySelectorAll('[id]'))if(!ids.has(n.id))ids.set(n.id,n);
   const out=root.cloneNode(false), libs=svg('defs'),complete=new Map(),used=new Set();
   let counter=0,total=0;
   function remember(src,copy,whole){
     work.push(copy);if(src.id){used.add(copy.id);if(whole)complete.set(src,copy.id);retained.set(src,copy);}
   }
   function copyScene(src,parent,whole=false){
     if(src.nodeType!==1){if(whole&&src.nodeType===3)parent.append(src.cloneNode());return;}
     if(src.matches(mark))return;
     const keep=whole||want.has(src);if(!keep&&!spine.has(src))return;
     const copy=src.cloneNode(false);parent.append(copy);remember(src,copy,keep);
     for(const c of src.childNodes)copyScene(c,copy,keep);
   }
   work.push(out);if(out.id)used.add(out.id);
   for(const c of root.children)copyScene(c,out);
   function uid(){let id;do{id='selected-def-'+(++counter);}while(used.has(id)||ids.has(id));return id;}
   function resolve(id){
     const src=ids.get(id);if(!src)return id;
     if(complete.has(src))return complete.get(src);
     const c=src.cloneNode(true);clean(c);
     // Preserve inherited presentation on a definition (e.g. fill/currentColor on <defs>).
     const ancestors=[];for(let a=src.parentElement;a&&a!==root;a=a.parentElement)ancestors.unshift(a);
     let parent=libs;for(const a of ancestors){
       const g=svg('g');for(const attr of a.attributes){
         if(/^(color|fill|fill-opacity|fill-rule|stroke(?:-.*)?|font(?:-.*)?|text-anchor|style)$/i.test(attr.name))g.setAttribute(attr.name,attr.value);
       }if(g.attributes.length){parent.append(g);parent=g;}
     }parent.append(c);
     for(const node of all(c)){
       if(++total>12000)throw Error('选区引用过于复杂，请分成几个选区导出。');
       work.push(node);if(!node.id)continue;
       const old=node.id,original=ids.get(old),fresh=used.has(old)?uid():old;node.id=fresh;used.add(fresh);
       if(original&&!complete.has(original))complete.set(original,fresh);
     }
     return complete.get(src)||id;
   }
   for(let i=0;i<work.length;i++)for(const a of [...work[i].attributes]){
     let s=a.value;
     if(a.localName==='href'&&s[0]==='#')s='#'+resolve(s.slice(1));
     else if(s.includes('url('))s=s.replace(refs,(m,q,id)=>'url(#'+resolve(id)+')');
     if(s!==a.value)a.value=s;
   }
   if(libs.childNodes.length)out.prepend(libs);
   return clean(out);
 }
 function stageWrap(inner,w,h){
   const o=svg('svg');o.setAttribute('viewBox','0 0 '+w+' '+h);o.setAttribute('width',w);o.setAttribute('height',h);
   // Keep the original viewport for percentages, preserveAspectRatio and nested SVGs. The outer SVG supplies the crop.
   inner.setAttribute('x',0);inner.setAttribute('y',0);inner.setAttribute('width',w);inner.setAttribute('height',h);
   inner.style.setProperty('overflow','visible');o.append(inner);return o;
 }
 function numeric(v,def=0){const n=parseFloat(v);return Number.isFinite(n)?n:def;}
 function geometric(scene){
   const host=document.createElement('div');
   host.style.cssText='all:initial;position:fixed;left:0;top:0;opacity:0;pointer-events:none;z-index:-1;';
   const sh=host.attachShadow({mode:'closed'});sh.append(scene);document.body.append(host);
   let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
   try{
     const inv=scene.getScreenCTM().inverse(), ids=new Map([...scene.querySelectorAll('[id]')].map(n=>[n.id,n]));
     for(const n of scene.querySelectorAll('path,rect,line,polygon,polyline,ellipse,circle,text,use,image')){
       if(n.closest(refGroup))continue;
       const sty=getComputedStyle(n);if(sty.display==='none'||sty.visibility==='hidden'||sty.visibility==='collapse')continue;
       let bb,m;try{bb=n.getBBox({fill:true,stroke:true,markers:true,clipped:true});m=inv.multiply(n.getScreenCTM());}catch{continue;}
       if(!finite(bb.x,bb.y,bb.width,bb.height,m.a,m.b,m.c,m.d,m.e,m.f))continue;
       const scale=Math.hypot(m.a,m.b,m.c,m.d),sw=Math.max(0,numeric(sty.strokeWidth,1));
       let pad=sty.stroke==='none'?0:(sty.vectorEffect==='non-scaling-stroke'?1:scale)*sw*Math.max(1,numeric(sty.strokeMiterlimit,4)/2);
       for(const v of [sty.markerStart,sty.markerMid,sty.markerEnd]){
         const id=/#([^'")\s]+)/.exec(v||'')?.[1],mk=ids.get(id);if(!mk)continue;
         const mw=mk.markerWidth?.baseVal.value||3,mh=mk.markerHeight?.baseVal.value||3,vb=mk.viewBox?.baseVal;
         const sx=vb?.width?mw/vb.width:1,sy=vb?.height?mh/vb.height:1,rx=mk.refX?.baseVal.value||0,ry=mk.refY?.baseVal.value||0;
         const reach=Math.hypot(mw,mh)+Math.hypot((rx-(vb?.x||0))*sx,(ry-(vb?.y||0))*sy);
         pad=Math.max(pad,reach*scale*(mk.getAttribute('markerUnits')==='userSpaceOnUse'?1:sw));
       }
       for(const x of [bb.x,bb.x+bb.width])for(const y of [bb.y,bb.y+bb.height]){
         const p=new DOMPoint(x,y).matrixTransform(m);l=Math.min(l,p.x-pad);r=Math.max(r,p.x+pad);t=Math.min(t,p.y-pad);b=Math.max(b,p.y+pad);
       }
     }
   }finally{scene.remove();host.remove();}
   if(!finite(l,t,r,b))throw Error('选区内未找到可见图形。');
   return box(l-3,t-3,Math.max(6,r-l+6),Math.max(6,b-t+6));
 }
 const round=n=>Number(n.toFixed(8));
 function view(scene,bb,w,h){scene.setAttribute('viewBox',[bb.x,bb.y,bb.w,bb.h].map(round).join(' '));scene.setAttribute('width',String(w));scene.setAttribute('height',String(h));}
 const blobOf=n=>new Blob([new XMLSerializer().serializeToString(n)],{type:'image/svg+xml;charset=utf-8'});
 async function imageOf(node){
   const url=URL.createObjectURL(blobOf(node));try{const i=new Image();i.src=url;await i.decode();return i;}finally{URL.revokeObjectURL(url);}
 }
 async function ink(scene,bb,rounds=0){
   const scale=Math.min(5,2048/Math.max(bb.w,bb.h));
   const W=Math.max(2,Math.min(2048,Math.ceil(bb.w*scale))),H=Math.max(2,Math.min(2048,Math.ceil(bb.h*scale)));
   view(scene,bb,W,H);scene.setAttribute('preserveAspectRatio','none');
   const i=await imageOf(scene), c=document.createElement('canvas');c.width=W;c.height=H;
   const ctx=c.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('无法测量选区，请尝试整张导出。');
   ctx.drawImage(i,0,0,W,H);const a=ctx.getImageData(0,0,W,H).data;
   let l=W,t=H,r=-1,b=-1;
   for(let y=0,k=3;y<H;y++)for(let x=0;x<W;x++,k+=4)if(a[k]){if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;b=y;}
   if(r<0)throw Error('选区没有可见内容（可能已隐藏、完全透明或被裁剪）。');
   if(rounds<3&&(l===0||r===W-1||t===0||b===H-1))return ink(scene,box(bb.x-bb.w/2,bb.y-bb.h/2,bb.w*2,bb.h*2),rounds+1);
   // Inclusive alpha pixels rounded outwards, without a user-visible padding rectangle.
   return box(bb.x+l*bb.w/W,bb.y+t*bb.h/H,(r-l+1)*bb.w/W,(b-t+1)*bb.h/H);
 }
 async function selection(){
   globalThis.sketchSyncConnectors?.();
   const picks=members();if(!picks.length)throw Error('没有选中对象。请先在画布或图层树中选择对象。');
   if(document.fonts?.ready)await document.fonts.ready;
   const s=sceneSize(),scene=stageWrap(isolated(picks),s.w,s.h),estimate=geometric(scene),bb=await ink(scene,estimate);
   view(scene,bb,round(bb.w),round(bb.h));scene.removeAttribute('preserveAspectRatio');
   return {svg:scene,w:bb.w,h:bb.h,count:picks.length};
 }
 function canvasScene(){globalThis.sketchSyncConnectors?.();return {svg:clean(root.cloneNode(true)),...sceneSize()};}
 function nativePDF(){return typeof globalThis.mygo?.call==='function';}
 let sheet=null;
 function finishPrint(){if(!sheet)return;sheet.host.remove();sheet.rules.remove();document.documentElement.classList.remove('sketch-printing-art');document.title=sheet.title;sheet=null;}
 function preparePrint(art,file){
   finishPrint();let {w,h}=art;
   // PDF 1.7 max page size is 200 in. Scaling the sheet never rasterizes the drawing.
   const k=Math.min(1,14400/Math.max(w,h));w=Math.max(1,w*k);h=Math.max(1,h*k);
   const host=document.createElement('section');host.id='sketch-print-sheet';host.setAttribute('aria-hidden','true');
   const sh=host.attachShadow({mode:'closed'}),picture=art.svg.cloneNode(true);
   if(!picture.hasAttribute('viewBox'))picture.setAttribute('viewBox','0 0 '+art.w+' '+art.h);
   picture.setAttribute('width',w);picture.setAttribute('height',h);
   picture.style.setProperty('width',w+'px','important');picture.style.setProperty('height',h+'px','important');picture.style.setProperty('display','block','important');
   sh.append(picture);const rules=document.createElement('style');rules.textContent='@media print{@page{size:'+w+'px '+h+'px;margin:0}html.sketch-printing-art,html.sketch-printing-art body{width:'+w+'px!important;height:'+h+'px!important;}}';
   sheet={host,rules,title:document.title};document.head.append(rules);document.body.append(host);document.title=file.replace(/\.pdf$/i,'');document.documentElement.classList.add('sketch-printing-art');return {w,h};
 }
 async function pdf(art,file){
   const dim=preparePrint(art,file);
   if(nativePDF())try{
     const encoded=await globalThis.mygo.call('SketchPDF.Print',dim.w/96,dim.h/96);
     if(typeof encoded!=='string'||!encoded.startsWith('JVBER'))throw Error('桌面端未返回有效的 PDF。');
     const data=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
     return new Blob([data],{type:'application/pdf'});
   }finally{finishPrint();}
   if(typeof window.print!=='function'){finishPrint();throw Error('此浏览器没有打印功能。请在 Edge 或 Chrome 打开离线 HTML。');}
   // afterprint is async in some browsers; do not tear down the print source before it fires.
   window.addEventListener('afterprint',finishPrint,{once:true});try{window.print();}catch(e){finishPrint();throw e;}return null;
 }
 globalThis.sketchExportArt={selection,canvasScene,members,pdf,nativePDF,blobOf};
})();