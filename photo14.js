/* Local photo insertion: SVG data image, calibrated bar, and optional live vector inset. */
;(()=>{
 'use strict';
 const nav=document.querySelector('header>nav');if(!nav)return;
 const h=(tag,t)=>{const x=document.createElement(tag);if(t)x.textContent=t;return x};
 const button=(id,t)=>{const b=h('button',t);b.type='button';b.id=id;return b};
 const photo=button('photo14-open','实验照片'),dlg=h('dialog');dlg.id='photo14-dialog';dlg.setAttribute('aria-labelledby','photo14-title');
 nav.append(photo);document.body.append(dlg);
 dlg.innerHTML='<h2 id="photo14-title">插入实验照片</h2><p>本地 PNG / JPEG，追加到当前画布。不会上传或修改原照片。</p><label>选择照片<input id="photo14-file" type="file" accept=".png,.jpg,.jpeg,image/png,image/jpeg"></label><div id="photo14-frame"><img id="photo14-preview" alt="照片和局部范围预览" hidden><div id="photo14-crop-mark" hidden></div></div>'+
 '<label class="photo14-check"><input type="checkbox" id="photo14-lock" checked>锁定照片底图，避免误拖</label>'+
 '<label class="photo14-check"><input type="checkbox" id="photo14-scale">添加定量标尺</label><div id="photo14-scale-fields" class="photo14-grid" hidden><label>原图上的像素长度<input id="photo14-pixels" type="number" min=".01" step="any" placeholder="例如 200"></label><label>对应实际长度（μm）<input id="photo14-micro" type="number" min=".000001" step="any" placeholder="例如 10"></label><label>标尺标注长度（μm）<input id="photo14-length" type="number" min=".000001" step="any" placeholder="例如 5"></label></div>'+
 '<label class="photo14-check"><input type="checkbox" id="photo14-inset">添加虚线选框与局部放大图</label><div id="photo14-inset-fields" class="photo14-grid" hidden><label>距左（%）<input id="photo14-x" type="number" min="0" max="90" value="34"></label><label>距上（%）<input id="photo14-y" type="number" min="0" max="90" value="30"></label><label>宽度（%）<input id="photo14-w" type="number" min="5" max="85" value="30"></label><label>高度（%）<input id="photo14-h" type="number" min="5" max="85" value="34"></label></div>'+
 '<p role="status" id="photo14-status">先选择原图。没有标定数据时请勿加定量标尺。</p><footer><button type="button" id="photo14-close">取消</button><button type="button" id="photo14-apply" class="primary" disabled>追加到画布</button></footer>';
 const el=k=>dlg.querySelector('#photo14-'+k);
 let record,revision=0;
 const msg=t=>el('status').textContent=t;
 const clean=n=>String(+Number(n).toFixed(6));
 const attr=(n,k,v)=>n.setAttribute(k,typeof v==='number'?clean(v):v);
 const make=(p,tag,atts={})=>{const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(atts))attr(n,k,v);if(p)p.append(n);return n};
 function reset(){
   revision++;record=null;el('file').value='';el('preview').removeAttribute('src');el('preview').hidden=true;el('apply').disabled=true;
   el('crop-mark').hidden=true;msg('先选择原图。没有标定数据时请勿加定量标尺。');
 }
 const dataUrl=b=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=()=>reject(Error('无法读取图像。'));r.readAsDataURL(b)});
 async function localPhoto(f){
   if(!f||f.size<16||f.size>2900*1024)throw Error('请选择 2.83 MiB 以内的本地 PNG 或 JPEG。');
   const a=new Uint8Array(await f.arrayBuffer());
   const png=[137,80,78,71,13,10,26,10].every((v,i)=>a[i]===v),jpg=a[0]===255&&a[1]===216&&a[2]===255;
   if(!png&&!jpg)throw Error('文件内容不是 PNG 或 JPEG。');
   const view=new DataView(a.buffer);
   let dims=null;
   if(png&&a.length>=24&&a[12]===73&&a[13]===72&&a[14]===68&&a[15]===82)dims=[view.getUint32(16),view.getUint32(20)];
   else if(jpg){
     for(let i=2;i<a.length-8;){
       if(a[i++]!==255)break;
       while(i<a.length&&a[i]===255)i++;
       const marker=a[i++];if(marker===0xd9||marker===0xda||i+2>a.length)break;
       if(marker===1||marker>=0xd0&&marker<=0xd7)continue;
       const len=view.getUint16(i);if(len<2||i+len>a.length)break;
       if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&len>=8){dims=[view.getUint16(i+5),view.getUint16(i+3)];break;}
       i+=len;
     }
   }
   if(!dims||Math.min(...dims)<=0||Math.max(...dims)>10000||dims[0]*dims[1]>24_000_000)throw Error('无有效照片尺寸，或照片超过 2400 万像素／单边 10000 像素。');
   const mime=png?'image/png':'image/jpeg';
   const url=await dataUrl(new Blob([f],{type:mime}));
   const image=new Image();image.src=url;await image.decode();
   const w=image.naturalWidth,h=image.naturalHeight;
   if(!(w>0&&h>0)||w*h>24_000_000||Math.max(w,h)>10000)throw Error('照片像素过大；请先缩小到 2400 万像素内。');
   return {url,w,h,name:cleanLayerName(f.name)};
 }
 function cropRect(){
   const [x,y,w,h]=['x','y','w','h'].map(k=>el(k).valueAsNumber);
   if([x,y,w,h].some(v=>!Number.isFinite(v))||x<0||y<0||w<5||h<5||w>85||h>85||x+w>100||y+h>100)throw Error('局部范围须在照片内，宽高各为 5%–85%。');
   return [x/100,y/100,w/100,h/100];
 }
 function preview(){
   el('scale-fields').hidden=!el('scale').checked;el('inset-fields').hidden=!el('inset').checked;const mark=el('crop-mark');mark.hidden=true;
   if(!record||!el('inset').checked)return;
   try{
     const [x,y,w,h]=cropRect(),r=el('preview').getBoundingClientRect(),pr=el('frame').getBoundingClientRect();
     Object.assign(mark.style,{left:r.left-pr.left+x*r.width+'px',top:r.top-pr.top+y*r.height+'px',width:w*r.width+'px',height:h*r.height+'px'});
     mark.hidden=false;
   }catch{}
 }
 function view(){
   const b=root.viewBox.baseVal;if(b.width>0&&b.height>0)return b;
   const w=svgIntrinsicLength(root.getAttribute('width')),h=svgIntrinsicLength(root.getAttribute('height'));
   if(w>0&&h>0)return{x:0,y:0,width:w,height:h};throw Error('画布尺寸不明确，请先建立画布。');
 }
 function insert(){
   const data=record;if(!data)return;const box=view(),inset=el('inset').checked,sc=el('scale').checked,crop=inset?cropRect():null;
   let scaleLength=0,physical=0;
   if(sc){
     const [pixels,microns,length]=['pixels','micro','length'].map(k=>el(k).valueAsNumber);
     if([pixels,microns,length].some(v=>!Number.isFinite(v)||v<=0)||pixels>data.w)throw Error('请填有效的原图像素、已知实际长度和标尺长度。');
     scaleLength=(pixels/microns)*length;physical=length;
     if(scaleLength>data.w*.72||scaleLength/data.w<.012)throw Error('标尺相对于照片太长或太短，请改一下标注长度。');
   }
   const a=data.w/data.h,w=Math.min(box.width*(inset ? .54 : .74),box.height*.78*a),h=w/a,
       x=box.x+(inset?box.width*.07:(box.width-w)/2),y=box.y+(box.height-h)/2;
   let token;do{token='photo-'+Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>n.toString(16).padStart(2,'0')).join('')}while(root.querySelector('[id="'+token+'"]'));
   const g=make(null,'g',{id:token,'data-sketch-label-default':data.name||'实验照片'});
   const image=make(g,'image',{id:token+'-image',x,y,width:w,height:h,href:data.url,'data-sketch-label-default':'原照片'});
   if(el('lock').checked)image.setAttribute('data-sketch-locked','1');
   const fw=Math.max(.25,Math.min(w,h)*.009);
   if(sc){
     const barW=scaleLength/data.w*w,bx=x+w*.075,by=y+h*.88,sz=Math.max(.5,h*.055),stroke=Math.max(.22,h*.014);
     const bar=make(g,'g',{id:token+'-scale','data-sketch-label-default':'定量标尺 · '+physical+' μm'});
     make(bar,'rect',{x:bx-sz*.35,y:by-sz*1.04,width:Math.max(barW,sz*4.5)+sz*.7,height:sz*1.58,rx:sz*.3,fill:'#172d26','fill-opacity':.74});
     make(bar,'line',{x1:bx,x2:bx+barW,y1:by,y2:by,stroke:'#fff','stroke-width':stroke});
     make(bar,'text',{x:bx,y:by-sz*.34,'font-size':sz,'font-family':'sans-serif','font-weight':700,fill:'#fff'}).textContent=physical+' μm';
   }
   if(crop){
     const [fx,fy,fwc,fhc]=crop,X=x+w*fx,Y=y+h*fy,CW=w*fwc,CH=h*fhc;
     const ia=CW/CH,iw=Math.min(box.width*.30,box.height*.64*ia),ih=iw/ia,ix=box.x+box.width*.65,iy=box.y+(box.height-ih)/2;
     const g2=make(g,'g',{id:token+'-zoom','data-sketch-label-default':'局部放大'});
     make(g2,'path',{d:'M'+clean(X+CW)+' '+clean(Y+CH/2)+'L'+clean(ix)+' '+clean(iy+ih/2),fill:'none',stroke:'#b7485b','stroke-width':fw*.8,'stroke-dasharray':clean(fw*3)+' '+clean(fw*2)});
     make(g2,'rect',{x:X,y:Y,width:CW,height:CH,fill:'none',stroke:'#b7485b','stroke-width':fw,'stroke-dasharray':clean(fw*3)+' '+clean(fw*2)});
     const clip=make(g2,'svg',{x:ix,y:iy,width:iw,height:ih,viewBox:[X,Y,CW,CH].map(clean).join(' ')});
     make(clip,'use',{href:'#'+token+'-image'});
     make(g2,'rect',{x:ix,y:iy,width:iw,height:ih,fill:'none',stroke:'#b7485b','stroke-width':fw});
   }
   const before=current(),nodeXml=xml.serializeToString(g);
   if(new Blob([before,nodeXml]).size>svgLimit||root.querySelectorAll('*').length+g.querySelectorAll('*').length+2>globalThis.sketchNodeLimit)throw Error('加入照片后超出画布容量；请缩小原图或新建单独的画布。');
   root.append(g);snap(before);refresh();dlg.close();notify('已追加实验照片'+(sc?'、标尺':'')+(inset?'和局部放大':'')+'。可一次撤销。');
 }
 photo.onclick=()=>{reset();dlg.showModal();el('file').focus()};
 el('close').onclick=()=>dlg.close();
 dlg.addEventListener('close',reset);
 el('file').onchange=async e=>{
   const id=++revision;record=null;el('apply').disabled=true;
   try{
     const data=await localPhoto(e.target.files[0]);if(revision!==id||!dlg.open)return;
     record=data;el('preview').src=data.url;el('preview').hidden=false;await el('preview').decode();
     if(revision!==id||!dlg.open)return;el('apply').disabled=false;msg('已读取 '+data.w+'×'+data.h+' px。本照片只在本机处理。');preview();
   }catch(err){if(revision===id){el('preview').hidden=true;msg(err.message||'无法读取照片。')}}
 };
 for(const k of ['scale','inset','x','y','w','h'])el(k).addEventListener('input',preview);
 window.addEventListener('resize',()=>{if(dlg.open)preview()});
 el('apply').onclick=()=>{try{insert()}catch(e){msg(e.message||'未能插入照片。')}};
})();
