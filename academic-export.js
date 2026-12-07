/* Print planning is offline. mm/cm/pt are physical; internal SVG user coordinates are not points. */
;(() => {
 'use strict';
 const $=id=>document.getElementById(id),el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;},ns='http://www.w3.org/2000/svg',round=n=>Number(n.toFixed(5));
 const btn=(id,text)=>{const b=el('button',text);b.id=id;b.type='button';return b;},opt=(p,val,text)=>{const o=el('option',text);o.value=val;p.append(o);};
 const specNames={art:'图稿本身的物理尺寸（按 96 CSS px/英寸）',single:'论文单栏 · 8.5 cm',double:'论文双栏 · 17.8 cm',toc:'TOC · 8.25 × 4.45 cm（等比放入）',custom:'自定栏宽（cm）'};
 function specMenu(id,first='single'){const s=el('select');s.id=id;for(const [k,v] of Object.entries(specNames))opt(s,k,v);s.value=first;return s;}
 function cmValue(n){const v=Number(n.value);if(!Number.isFinite(v)||v<0.1||v>100)throw Error('自定义栏宽须在 0.1 至 100 cm 之间。');return v;}
 function physical(art,spec,num){
   const W=spec==='art'?art.w*2.54/96:spec==='single'?8.5:spec==='double'?17.8:spec==='toc'?8.25:cmValue(num);
   return {W,H:spec==='toc'?4.45:W*art.h/art.w,contain:spec==='toc'};
 }
 const paperWrap=el('div'),paper=specMenu('export-paper','single'),cw=el('input'),lbl=el('label','输出物理尺寸'),cl=el('label','自定栏宽（cm）');
 cw.type='number';cw.min='.1';cw.max='100';cw.step='.05';cw.value='8.5';cw.id='export-width-cm';lbl.append(paper);cl.append(cw);cl.hidden=true;paperWrap.append(lbl,cl);paperWrap.id='export-paper-options';paperWrap.hidden=true;
 $('export-png-settings').querySelector('label[for="export-size"]').after(paperWrap);
 opt($('export-size'),'dpi300','按物理尺寸 · 300 DPI');opt($('export-size'),'dpi600','按物理尺寸 · 600 DPI');opt($('export-format'),'tiff','TIFF 高分辨率图片 · 无压缩 RGBA');
 const hint=$('export-size').closest('label').parentElement.querySelector('.export-help');
 const origHint=hint?.textContent;
 function pixels(art,dpi){
   const {W,H,contain}=physical(art,paper.value,cw),width=Math.max(1,Math.round(W/2.54*dpi)),height=Math.max(1,Math.round(H/2.54*dpi));
   if(width>10000||height>10000||width*height>26e6)throw Error('超过单边 10000 像素或 2600 万像素上限。请减小栏宽、降低 DPI，或使用 SVG/PDF。');
   return {...art,width,height,dpi,contain};
 }
 function controls(raster,mode,busy){const exact=raster&&/^dpi(300|600)$/.test(mode);paperWrap.hidden=!exact;cl.hidden=paper.value!=='custom';paper.disabled=cw.disabled=busy;
   if(hint)hint.textContent=exact?'按所选纸面尺寸计算像素并写入文件分辨率。TOC 保留长宽比；留白不会裁掉图稿。':origHint;
 }
 const redraw=()=>globalThis.sketchExportRenders.refresh();paper.addEventListener('change',redraw);cw.addEventListener('input',redraw);
 // Make a real PNG pHYs chunk (pixels per meter), replacing the browser's optional 96-dpi hint.
 const table=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
 function crc(data){let c=0xffffffff;for(const v of data)c=table[(c^v)&255]^(c>>>8);return (~c)>>>0;}
 async function pngDPI(blob,dpi){
   const a=new Uint8Array(await blob.arrayBuffer()),dv=new DataView(a.buffer),phys=new Uint8Array(21),pv=new DataView(phys.buffer);
   const ppm=Math.round(dpi/.0254);pv.setUint32(0,9);phys.set([112,72,89,115],4);pv.setUint32(8,ppm);pv.setUint32(12,ppm);phys[16]=1;pv.setUint32(17,crc(phys.subarray(4,17)));
   const out=[a.subarray(0,8)];for(let k=8;k<a.length;){if(k+12>a.length)throw Error('PNG 结构无效。');const n=dv.getUint32(k),end=k+12+n;if(end>a.length)throw Error('PNG 数据不完整。');
      const tag=String.fromCharCode(...a.subarray(k+4,k+8));if(tag!=='pHYs')out.push(a.subarray(k,end));if(tag==='IHDR')out.push(phys);k=end;}
   return new Blob(out,{type:'image/png'});
 }
 // Baseline little-endian TIFF: one uncompressed interleaved RGBA strip, straight alpha, physical DPI rationals.
 function tiff(ctx,w,h,dpi){
   const count=14,ifd=8,end=ifd+2+12*count+4,bits=end,xres=bits+8,yres=xres+8,strip=yres+8;
   const header=new Uint8Array(strip),v=new DataView(header.buffer),u16=(o,n)=>v.setUint16(o,n,true),u32=(o,n)=>v.setUint32(o,n,true);
   header.set([73,73,42,0]);u32(4,ifd);u16(ifd,count);let i=ifd+2;
   const entry=(tag,type,n,value)=>{u16(i,tag);u16(i+2,type);u32(i+4,n);if(type===3&&n===1)u16(i+8,value);else u32(i+8,value);i+=12;};
   entry(256,4,1,w);entry(257,4,1,h);entry(258,3,4,bits);entry(259,3,1,1);entry(262,3,1,2);entry(273,4,1,strip);entry(277,3,1,4);entry(278,4,1,h);entry(279,4,1,w*h*4);entry(282,5,1,xres);entry(283,5,1,yres);entry(284,3,1,1);entry(296,3,1,2);entry(338,3,1,2);
   for(let j=0;j<4;j++)u16(bits+j*2,8);for(const loc of [xres,yres]){u32(loc,dpi);u32(loc+4,1);}
   return new Blob([header,ctx.getImageData(0,0,w,h).data],{type:'image/tiff'});
 }
 const clip=btn('copy-image','复制图片'),launch=btn('academic-open','学术换肤 / 体检');$('export-options').after(clip);$('export-options').before(launch);
 clip.title='复制透明 PNG 到系统剪贴板，然后在 PPT 或 Word 里粘贴';let lastPNG=null;
 const native=()=>typeof globalThis.mygo?.call==='function';
 const toBase64=blob=>new Promise((ok,no)=>{const f=new FileReader();f.onload=()=>ok(f.result.split(',').pop());f.onerror=()=>no(Error('无法读取图片。'));f.readAsDataURL(blob);});
 let cdlg=null;
 function offerDownload(){
   if(!cdlg){cdlg=el('dialog');cdlg.id='academic-copy-fallback';cdlg.setAttribute('aria-label','复制图片未完成');const h=el('h2','没有写入剪贴板'),p=el('p','浏览器或系统未允许复制图片。你可以下载同一张 PNG，再插入 PPT 或 Word。'),f=el('footer'),cancel=btn('academic-copy-cancel','取消'),dl=btn('academic-copy-download','改为下载 PNG');f.append(cancel,dl);cdlg.append(h,p,f);document.body.append(cdlg);cancel.onclick=()=>cdlg.close();dl.onclick=()=>{if(lastPNG)save(lastPNG,'png');cdlg.close();};cdlg.onclose=()=>{lastPNG=null;};}
   cdlg.showModal();
 }
 clip.onclick=async()=>{
   if(clip.disabled)return;clip.disabled=true;lastPNG=null;
   const promise=globalThis.sketchExportRenders.quickPNG();
   try{
     if(native()){lastPNG=await promise;await globalThis.mygo.call('SketchClipboard.CopyPNG',await toBase64(lastPNG));}
     else if(navigator.clipboard?.write&&typeof ClipboardItem==='function')await navigator.clipboard.write([new ClipboardItem({'image/png':promise})]);
     else throw Error('此环境不支持图片剪贴板。');
     lastPNG=null;notify('已复制 PNG，可到 PPT 或 Word 中粘贴。');
   }catch(e){try{lastPNG=await promise;offerDownload();}catch(e2){notify('图片生成失败：'+e2.message);}}
   finally{clip.disabled=false;}
 };
 // Theme and lint inspect an isolated, rendered copy at intrinsic CSS dimensions. Pan/zoom and editor styles cannot change a physical measurement.
 const targets='text,tspan,path,rect,ellipse,circle,line,polyline,polygon,use', defs='defs,marker,symbol,pattern,mask,clipPath,filter',pal={
  journal:{name:'Nature 风（示意，非官方规则）',font:'Arial, Helvetica, sans-serif',line:.65,colors:['#386FA4','#B04B52','#428278','#D99343','#746799','#5A7A44','#AB728A','#786650']},
  accessible:{name:'色盲友好（Okabe–Ito）',font:'Arial, Helvetica, sans-serif',line:.75,colors:['#0072B2','#D55E00','#009E73','#E69F00','#56B4E9','#CC79A7','#F0E442','#000000']},
  mono:{name:'黑白打印（灰阶）',font:'Georgia, "Times New Roman", serif',line:.75,colors:['#252525','#555555','#777777','#999999','#BABABA','#D4D4D4']}
 };
 function mounted(fn){
   const art=globalThis.sketchExportArt.canvasScene(),stage=art.svg,live=[root,...root.querySelectorAll('*')],copy=[stage,...stage.querySelectorAll('*')];
   if(live.length!==copy.length)throw Error('请先结束正在进行的画布操作。');
   const host=el('div');host.style.cssText='all:initial;position:fixed;left:0;top:0;visibility:visible;opacity:0;pointer-events:none;z-index:-1;color:black;';
   const sr=host.attachShadow({mode:'closed'});stage.setAttribute('x','0');stage.setAttribute('y','0');stage.setAttribute('width',art.w);stage.setAttribute('height',art.h);stage.style.setProperty('width',art.w+'px');stage.style.setProperty('height',art.h+'px');sr.append(stage);document.body.append(host);
   try{return fn({art,live,copy,stage});}finally{host.remove();}
 }
 function shown(n){
   const c=getComputedStyle(n);if(c.visibility==='hidden'||c.visibility==='collapse')return false;
   for(let p=n;p&&p.namespaceURI===ns;p=p.parentElement){const s=getComputedStyle(p);if(s.display==='none'||Number(s.opacity)===0)return false;}
   return true;
 }
 const cpx=x=>/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?(?:px)?$/i.test(x)?Number.parseFloat(x):NaN;
 function minimumScale(m){const s=m.a*m.a+m.b*m.b+m.c*m.c+m.d*m.d,det=m.a*m.d-m.b*m.c;return Math.sqrt(Math.max(0,(s-Math.sqrt(Math.max(0,s*s-4*det*det)))/2));}
 function measureNodes({art,live,copy},spec,num){
   const paper=physical(art,spec,num),factor=72/2.54*(paper.contain?Math.min(paper.W/art.w,paper.H/art.h):paper.W/art.w);
   const rows=[],items=[];
   for(let i=1;i<copy.length;i++){
     const n=copy[i];if(!n.matches(targets)||n.closest(defs)||!shown(n))continue;
     const prop=getComputedStyle(n),m=n.getScreenCTM();if(!m)continue;
     const isText=n.localName==='text'||n.localName==='tspan';const own=isText&&[...n.childNodes].some(c=>c.nodeType===3&&c.textContent.trim());
     const paintedText=prop.fill!=='none'&&Number(prop.fillOpacity)!==0||prop.stroke!=='none'&&Number(prop.strokeOpacity)!==0;
     const fscale=Math.hypot(m.c,m.d),sscale=prop.vectorEffect==='non-scaling-stroke'?1:minimumScale(m);
     const fp=cpx(prop.fontSize)*fscale*factor,sw=cpx(prop.strokeWidth),sp=sw*sscale*factor;
     const stroked=prop.stroke!=='none'&&Number(prop.strokeOpacity)!==0;
     if(own&&paintedText&&fp>0&&fp<6-1e-4)rows.push({kind:'小字',pt:fp,idx:i});
     if(stroked&&sp>0&&sp<.5-1e-4)rows.push({kind:'细线',pt:sp,idx:i});
     items.push({i,n,live:live[i],prop,isText,own,sw,sscale,sp,stroked,factor});
   }
   return {rows,items,paper};
 }
 const colorCtx=document.createElement('canvas').getContext('2d');
 function rgb(v){
   if(!colorCtx||!v||v==='none'||v.includes('url(')||v.includes('(')&&!/^rgba?\(/.test(v))return null;
   colorCtx.fillStyle='#010203';colorCtx.fillStyle=v;const c=colorCtx.fillStyle;
   if(/^#[\da-f]{6}$/i.test(c))return [1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
   const a=/^rgba?\(([\d.\s,]+)\)/.exec(c);if(!a)return null;const l=a[1].split(',').map(Number);return l.length>3&&l[3]!==1?null:l.slice(0,3);
 }
 const L=col=>{const c=col.map(x=>{const q=x/255;return q<.04045?q/12.92:((q+.055)/1.055)**2.4;});return .2126*c[0]+.7152*c[1]+.0722*c[2];};
 function mapper(t){
   const map=new Map(),used=new Set();
   return v=>{const a=rgb(v);if(!a)return null;const key=a.join(',');if(map.has(key))return map.get(key);
    const neutrality=Math.max(...a)-Math.min(...a);if(neutrality<12){if(t!==pal.mono)return null;const g=Math.round(.2126*a[0]+.7152*a[1]+.0722*a[2]);return '#'+g.toString(16).padStart(2,'0').repeat(3);}
    let options=t.colors.map(c=>({c,a:rgb(c)})),avail=options.filter(z=>!used.has(z.c));if(avail.length)options=avail;
    if(t===pal.mono)options.sort((p,q)=>Math.abs(L(p.a)-L(a))-Math.abs(L(q.a)-L(a)));
    else options.sort((p,q)=>p.a.reduce((s,x,i)=>s+(x-a[i])**2,0)-q.a.reduce((s,x,i)=>s+(x-a[i])**2,0));
    const pick=options[0].c;used.add(pick);map.set(key,pick);return pick;
   };
 }
 function themePlan(data,spec,num,key){
   const t=pal[key],{items}=measureNodes(data,spec,num),map=mapper(t),steps=[];
   const locked=n=>!!globalThis.sketchObjectIsLocked?.(n)||!!n.closest('[data-sketch-locked="1"]');
   const guarded=n=>locked(n)||!!n.querySelector('[data-sketch-locked="1"]');
   const hasLocks=data.live.some(locked);
   function set(i,n,prop,v,old){if(!v||v.toLowerCase()===String(old).toLowerCase())return;const existing=n.style.getPropertyValue(prop);if(v===existing)return;
     const a=rgb(v),b=rgb(old);if(a&&b&&a.join(',')===b.join(',')&&['fill','stroke','stop-color'].includes(prop))return;
     steps.push({i,p:prop,v,from:old});}
   for(const {n,live:obj,i,prop,isText,sw,sscale,sp,stroked,factor} of items){
     if(guarded(obj))continue;
     if(isText)set(i,n,'font-family',t.font,prop.fontFamily);
     if(stroked&&Number.isFinite(sp)&&sp>0&&sp<t.line&&sscale>0)set(i,n,'stroke-width',String(round(t.line/(sscale*factor))),prop.strokeWidth);
     for(const p of ['fill','stroke']){const old=prop.getPropertyValue(p),color=map(old);if(color)set(i,n,p,color,old);}
   }
   // Shared paints affect their referents: freeze them if any drawing is locked. Never alter imported image pixels.
   if(!hasLocks)for(let i=1;i<data.copy.length;i++){
     const n=data.copy[i];if(!n.closest(defs)||n.closest('clipPath,mask,filter')||!n.matches('stop,path,rect,line,circle,ellipse,polyline,polygon,text,tspan'))continue;
     const prop=getComputedStyle(n);for(const p of n.localName==='stop'?['stop-color']:['fill','stroke']){const old=prop.getPropertyValue(p),color=map(old);if(color)set(i,n,p,color,old);}
   }
   return {steps,freeze:hasLocks};
 }
 const acad=el('dialog');acad.id='academic-dialog';acad.setAttribute('aria-labelledby','academic-heading');acad.innerHTML='<h2 id="academic-heading">学术换肤与投稿体检</h2><p>按成品尺寸检查风险，不是期刊合规认证。点选风险可回到原图；转曲文字、位图中的字与线、引用图元内部不会自动识别。</p><div id="academic-selectors"></div><div id="academic-actions"></div><p role="status" aria-live="polite" id="academic-status"></p><div id="academic-preview" hidden><img alt="主题预览图"><p id="academic-diff"></p></div><ol id="academic-risks"></ol><footer></footer>';document.body.append(acad);
 const spec=specMenu('academic-paper','single'),col=el('input'),theme=el('select'),colLabel=el('label','自定义宽度（cm）');col.type='number';col.min='.1';col.max='100';col.step='.05';col.value='8.5';col.id='academic-width-cm';colLabel.append(col);colLabel.hidden=true;
 theme.id='academic-theme';for(const [k,t] of Object.entries(pal))opt(theme,k,t.name);
 const pLabel=el('label','目标栏宽'),tLabel=el('label','主题');pLabel.append(spec);tLabel.append(theme);$('academic-selectors').append(pLabel,colLabel,tLabel);
 const check=btn('academic-check','体检当前图'),preview=btn('academic-see','预览换肤'),apply=btn('academic-apply','应用换肤'),bye=btn('academic-close','关闭');
 $('academic-actions').append(check,preview);acad.querySelector('footer').append(bye,apply);apply.disabled=true;const stat=$('academic-status'),risks=$('academic-risks'),panel=$('academic-preview');
 let plan=null,previewURL=null;
 function clearPlan(){plan=null;apply.disabled=true;panel.hidden=true;panel.querySelector('img').removeAttribute('src');if(previewURL)URL.revokeObjectURL(previewURL);previewURL=null;}
 function changed(){clearPlan();risks.replaceChildren();stat.textContent='';colLabel.hidden=spec.value!=='custom';}
 [spec,theme,col].forEach(x=>x.addEventListener('input',changed));bye.onclick=()=>acad.close();acad.addEventListener('close',clearPlan);
 function automaticSpec(){
   const s=globalThis.sketchExportArt.canvasScene(),cm=s.w*2.54/96;
   return Math.abs(cm-17.8)<.025?'double':Math.abs(cm-8.25)<.025&&Math.abs(s.h*2.54/96-4.45)<.025?'toc':'single';
 }
 launch.onclick=()=>{if(!acad.open){spec.value=automaticSpec();changed();acad.showModal();check.click();}};
 check.onclick=()=>{clearPlan();risks.replaceChildren();try{mounted(data=>{const {rows,paper}=measureNodes(data,spec.value,col);stat.textContent=round(paper.W)+' cm 栏宽：'+(rows.length?'发现 '+rows.length+' 项风险。':'未检出低于 6 pt 的文字或低于 0.5 pt 的描边。');for(const row of rows.slice(0,60)){const obj=data.live[row.idx],li=el('li'),link=btn('','');link.textContent=row.kind+' · '+row.pt.toFixed(2)+' pt · '+label(obj);link.onclick=()=>{if(root.contains(obj)){acad.close();select(obj);}};li.append(link);risks.append(li);}if(rows.length>60)risks.append(el('li','另有 '+(rows.length-60)+' 项未展开。'));});}catch(e){stat.textContent=e.message;}};
 preview.onclick=()=>{clearPlan();risks.replaceChildren();try{mounted(data=>{
    const proposal=themePlan(data,spec.value,col,theme.value),x=data.art.svg.cloneNode(true),nodes=[x,...x.querySelectorAll('*')];
    // Restore exact dimensions for snapshot preview rather than offscreen measurement width.
    x.style.removeProperty('width');x.style.removeProperty('height');for(const s of proposal.steps)nodes[s.i].style.setProperty(s.p,s.v);
    previewURL=URL.createObjectURL(globalThis.sketchExportArt.blobOf(x));panel.querySelector('img').src=previewURL;panel.hidden=false;
    const labels={'font-family':'字体','stroke-width':'线宽',fill:'填充',stroke:'描边','stop-color':'渐变色'};let counts={};for(const s of proposal.steps)counts[s.p]=(counts[s.p]||0)+1;
    $('academic-diff').textContent=Object.entries(counts).map(([p,n])=>labels[p]+' '+n).join(' · ')||'图稿与此主题一致。';
    stat.textContent='拟修改 '+new Set(proposal.steps.map(s=>s.i)).size+' 个元素，画布尚未改动。'+(proposal.freeze?'已保护锁定对象和共享定义。':'')+'照片保留原色；细线按栏宽加至主题下限，保留粗线层级。请核对相近色与图例。';
    plan={root,source:current(),steps:proposal.steps,live:data.live};apply.disabled=!proposal.steps.length;
   });}catch(e){stat.textContent=e.message;}};
 apply.onclick=()=>{if(!plan||!plan.steps.length)return;if(root!==plan.root||current()!==plan.source){changed();stat.textContent='画布已变，请重新预览。';return;}
   const before=plan.source;for(const s of plan.steps)plan.live[s.i].style.setProperty(s.p,s.v);snap(before);refresh();acad.close();notify('已应用学术主题，可一次撤销。');};
 globalThis.sketchAcademic={pixels,controls,tiff,pngDPI,reset(){paper.value=automaticSpec();cl.hidden=true;}};
})();