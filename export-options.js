(() => {
  const dialog=$('export-dialog'), name=$('export-name'), format=$('export-format'), mode=$('export-size'), edge=$('export-edge'), bg=$('export-background'), go=$('export-go'), status=$('export-summary'), error=$('export-error');
  let busy=false;
  const MAX=4096;
  function fileBase(value){
    let clean=value.trim().replace(/\.(svg|png)$/i,'').replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g,'-').replace(/^[ .]+|[ .]+$/g,'');
    clean=Array.from(clean).slice(0,100).join('').replace(/[ .]+$/g,'');
    if(/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\s*\.|$)/i.test(clean))clean='图稿-'+clean;
    return clean;
  }
  function sizes(choice=mode.value){
    const vb=root.viewBox.baseVal, rect=root.getBoundingClientRect();
    const w=svgIntrinsicLength(root.getAttribute('width'))||(root.hasAttribute('width')?rect.width:vb.width)||rect.width;
    const h=svgIntrinsicLength(root.getAttribute('height'))||(root.hasAttribute('height')?rect.height:vb.height)||rect.height;
    if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw Error('没有可导出的尺寸。');
    const long=Math.max(w,h), size=choice==='custom'?Number(edge.value):null;
    if(size!==null&&(!Number.isInteger(size)||size<1||size>MAX))throw Error('请输入 1 至 4096 之间的整数。');
    const ratio=size!==null?size/long:Math.min(choice==='original'?1:2,MAX/long);
    return {w,h,width:Math.max(1,Math.min(MAX,Math.round(w*ratio))),height:Math.max(1,Math.min(MAX,Math.round(h*ratio)))};
  }
  function refresh(){
    const png=format.value==='png',custom=png&&mode.value==='custom';
    $('export-png-settings').hidden=!png;$('export-edge-wrap').hidden=!custom;
    edge.disabled=!custom||busy;
    const file=fileBase(name.value);
    try {
      if(!file)throw Error('请输入文件名。');
      const size=png?sizes():null;
      status.textContent=file+'.'+format.value+(size?' · '+size.width+' × '+size.height+' 像素':' · 矢量图，可继续编辑');
      go.disabled=busy;
      return {file:file+'.'+format.value,size,white:bg.value==='white'};
    }catch(e){status.textContent=e.message;go.disabled=true;return null;}
  }
  $('export-options').addEventListener('click',()=>{
    if(dialog.open)return;
    name.value=stem();format.value='png';mode.value='recommended';bg.value='transparent';edge.value='2400';error.textContent='';
    dialog.showModal();refresh();name.select();
  });
  [name,format,mode,edge,bg].forEach(el=>el.addEventListener('input',()=>{error.textContent='';refresh()}));
  $('export-close').onclick=()=>{if(!busy)dialog.close()};
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
  $('export-form').onsubmit=async e=>{
    e.preventDefault();if(busy)return;
    const opts=refresh();if(!opts)return;
    busy=true;go.textContent='正在生成…';error.textContent='';
    [name,format,mode,edge,bg,$('export-close')].forEach(el=>el.disabled=true);refresh();
    try{
      const blob=opts.size?await rasterize(opts.size,opts.white):new Blob([current()],{type:'image/svg+xml;charset=utf-8'});
      save(blob,opts.size?'png':'svg',opts.file);dialog.close();
    }catch(e){error.textContent='导出失败：'+e.message;}
    finally{
      busy=false;go.textContent='下载文件';
      [name,format,mode,bg,$('export-close')].forEach(el=>el.disabled=false);refresh();
    }
  };
  async function rasterize({w,h,width,height},white){
    globalThis.sketchSyncConnectors?.();
    const clone=root.cloneNode(true);
    clone.querySelectorAll('[data-sketch-select]').forEach(n=>n.removeAttribute('data-sketch-select'));
    if(!clone.hasAttribute('viewBox'))clone.setAttribute('viewBox','0 0 '+w+' '+h);
    clone.setAttribute('width',String(width));clone.setAttribute('height',String(height));
    const url=URL.createObjectURL(new Blob([xml.serializeToString(clone)],{type:'image/svg+xml;charset=utf-8'}));
    try{
      const im=new Image();im.src=url;await im.decode();
      const c=document.createElement('canvas');c.width=width;c.height=height;
      const ctx=c.getContext('2d');if(!ctx)throw Error('无法创建图片画布。');
      if(white){ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height)}
      ctx.drawImage(im,0,0);
      const b=await new Promise(resolve=>c.toBlob(resolve,'image/png'));if(!b)throw Error('无法生成 PNG。');
      return b;
    }finally{URL.revokeObjectURL(url)}
  }
  $('png').onclick=async()=>{try{const dim=dimensionsQuick();save(await rasterize(dim,false),'png')}catch(e){notify('导出失败：'+e.message)}};
  function dimensionsQuick(){return sizes('recommended')}
})();

