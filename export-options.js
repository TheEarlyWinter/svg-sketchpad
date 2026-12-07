;(() => {
 'use strict';
 const dialog=$('export-dialog'),name=$('export-name'),format=$('export-format'),mode=$('export-size'),edge=$('export-edge'),bg=$('export-background'),go=$('export-go'),status=$('export-summary'),error=$('export-error'),close=$('export-close');
 const scope=document.createElement('select'),scopeLabel=document.createElement('label'),purpose=document.createElement('p');
 scope.id='export-scope';scopeLabel.htmlFor=scope.id;scopeLabel.append('范围',scope);
 function option(parent,key,text){const opt=document.createElement('option');opt.value=key;opt.textContent=text;parent.append(opt);}
 option(scope,'canvas','整张画布');option(scope,'selection','仅选中对象 · 自动裁去白边');option(format,'pdf','PDF 矢量图 · 适合排版投稿');
 const formatLabel=format.closest('label');formatLabel.after(scopeLabel);scopeLabel.after(purpose);purpose.className='export-help';purpose.id='export-scope-help';scope.setAttribute('aria-describedby',purpose.id);
 let busy=false,generation=0,prepared=null,pending=false,failure='';
 const artAPI=()=>globalThis.sketchExportArt,academic=()=>globalThis.sketchAcademic,MAX=4096;
 function fileBase(value){
   let clean=value.trim().replace(/\.(svg|png|pdf|tiff?)$/i,'').replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g,'-').replace(/^[ .]+|[ .]+$/g,'');
   clean=Array.from(clean).slice(0,100).join('').replace(/[ .]+$/g,'');
   if(/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\s*\.|$)/i.test(clean))clean='图稿-'+clean;
   return clean;
 }
 function sizes(choice=mode.value,art=null){
   const vb=root.viewBox.baseVal,rect=root.getBoundingClientRect();
   const w=art?.w??(svgIntrinsicLength(root.getAttribute('width'))||(root.hasAttribute('width')?rect.width:vb.width)||rect.width);
   const h=art?.h??(svgIntrinsicLength(root.getAttribute('height'))||(root.hasAttribute('height')?rect.height:vb.height)||rect.height);
   if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw Error('没有可导出的尺寸。');
   if(choice==='dpi300'||choice==='dpi600')return academic().pixels({w,h},Number(choice.slice(3)));
   const long=Math.max(w,h),size=choice==='custom'?Number(edge.value):null;
   if(size!==null&&(!Number.isInteger(size)||size<1||size>MAX))throw Error('请输入 1 至 4096 之间的整数。');
   const ratio=size!==null?size/long:Math.min(choice==='original'?1:2,MAX/long);
   return {w,h,width:Math.max(1,Math.min(MAX,Math.round(w*ratio))),height:Math.max(1,Math.min(MAX,Math.round(h*ratio)))};
 }
 function refresh(){
   const png=format.value==='png'||format.value==='tiff',pdf=format.value==='pdf',custom=png&&mode.value==='custom',isSelection=scope.value==='selection';
   $('export-png-settings').hidden=!png;$('export-edge-wrap').hidden=!custom;edge.disabled=!custom||busy;
   if(academic())academic().controls(png,mode.value,busy);
   go.textContent=busy?'正在生成…':pdf&&!artAPI()?.nativePDF()?'打印 / 存为 PDF':'下载文件';
   purpose.textContent=pdf?'图形和文字采用矢量打印，原图中的位图仍为位图。'+(artAPI()?.nativePDF()?'桌面版直接生成 PDF。':'在打印窗口选择「另存为 PDF」；建议关闭页眉和页脚。'):isSelection?'保留对象在画布上的位置关系、裁剪、箭头和渐变。透明或隐藏内容不计入边界。':'导出不会更改画布或撤销记录。';
   const file=fileBase(name.value);
   try{
     if(!file)throw Error('请输入文件名。');
     if(isSelection&&!prepared)throw Error(failure||(pending?'正在测量选区…':'请先选择对象。'));
     const size=png?sizes(mode.value,isSelection?prepared:null):null;
     status.textContent=file+'.'+format.value+(size?' · '+size.width+' × '+size.height+' 像素'+(size.dpi?' · '+size.dpi+' DPI':''):pdf?' · 矢量 PDF':' · 矢量图，可继续编辑')+(isSelection?' · 已选 '+prepared.count+' 个对象':'');
     go.disabled=busy;return {file:file+'.'+format.value,size,white:bg.value==='white',fmt:format.value,isSelection};
   }catch(e){status.textContent=e.message;go.disabled=true;return null;}
 }
 function measure(){
   const seq=++generation;prepared=null;failure='';pending=scope.value==='selection';refresh();
   if(!pending)return;
   artAPI().selection().then(a=>{if(seq!==generation)return;prepared=a;pending=false;refresh();},e=>{if(seq!==generation)return;failure=e.message;pending=false;refresh();});
 }
 $('export-options').addEventListener('click',()=>{
   if(dialog.open)return;
   name.value=stem();format.value='png';scope.value='canvas';mode.value='recommended';bg.value='transparent';edge.value='2400';error.textContent='';
   if(academic())academic().reset();dialog.showModal();measure();name.select();
 });
 [name,format,mode,edge,bg].forEach(el=>el.addEventListener('input',()=>{error.textContent='';refresh();}));
 scope.addEventListener('change',()=>{error.textContent='';measure();});
 close.onclick=()=>{if(!busy)dialog.close();};dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 dialog.addEventListener('close',()=>{++generation;pending=false;prepared=null;});
 $('export-form').onsubmit=async e=>{
   e.preventDefault();if(busy)return;
   const opts=refresh();if(!opts)return;
   const selection=prepared;busy=true;error.textContent='';[name,format,mode,edge,bg,scope,close].forEach(el=>el.disabled=true);refresh();
   try{
     const art=opts.isSelection?selection:artAPI().canvasScene();
     let blob=null;
     if(opts.fmt==='png'||opts.fmt==='tiff')blob=await rasterize(opts.size,opts.white,art.svg,opts.fmt);
     else if(opts.fmt==='svg')blob=artAPI().blobOf(art.svg);
     else blob=await artAPI().pdf(art,opts.file);
     if(blob)save(blob,opts.fmt,opts.file);if(dialog.open)dialog.close();
   }catch(e){error.textContent='导出失败：'+e.message;}
   finally{busy=false;[name,format,mode,bg,scope,close].forEach(el=>el.disabled=false);refresh();}
 };
 async function rasterize({w,h,width,height,dpi,contain},white,source,fmt='png'){
   const fit=contain?Math.min(width/w,height/h):undefined,iw=contain?Math.max(1,Math.round(w*fit)):width,ih=contain?Math.max(1,Math.round(h*fit)):height;
   const clone=source.cloneNode(true);if(!clone.hasAttribute('viewBox'))clone.setAttribute('viewBox','0 0 '+w+' '+h);
   clone.setAttribute('width',iw);clone.setAttribute('height',ih);
   const url=URL.createObjectURL(artAPI().blobOf(clone));
   try{
     const im=new Image();im.src=url;await im.decode();const c=document.createElement('canvas');c.width=width;c.height=height;
     const ctx=c.getContext('2d');if(!ctx)throw Error('无法创建图片画布。');
     if(white){ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);}
     ctx.drawImage(im,(width-iw)/2,(height-ih)/2,iw,ih);if(fmt==='tiff')return academic().tiff(ctx,width,height,dpi||96);const b=await new Promise(resolve=>c.toBlob(resolve,'image/png'));if(!b)throw Error('无法生成 PNG。');return dpi?academic().pngDPI(b,dpi):b;
   }finally{URL.revokeObjectURL(url);}
 }
 globalThis.sketchExportRenders={quickPNG:()=>rasterize(sizes('recommended'),false,artAPI().canvasScene().svg),refresh};
 $('png').onclick=async()=>{try{const dim=sizes('recommended');save(await rasterize(dim,false,artAPI().canvasScene().svg),'png');}catch(e){notify('导出失败：'+e.message);}};
})();