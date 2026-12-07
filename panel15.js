/* Paper panel assembler. All art stays on the device. Only sanitized nodes enter the preview or the final SVG. */
;(() => {
  'use strict';
  const el=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
  const svg=(tag,attrs={})=>{const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;};
  const btn=(text,fn)=>{const n=el('button',text);n.type='button';n.onclick=fn;return n;};
  const maxPanels=16, maxSide=6, digits=x=>Number(x.toFixed(6)), alphabet='abcdefghijklmnop';
  const launcher=btn('多图拼版',open); launcher.id='panel15-open'; launcher.title='将多张 SVG 拼成一张可编辑的投稿图';
  const advanced=document.querySelector('#b14-advanced .b14-advanced-items'), nav=document.querySelector('header nav');
  (advanced||nav).append(launcher);
  const dlg=el('dialog');dlg.id='panel15-dialog';dlg.setAttribute('aria-labelledby','panel15-title');
  // The following markup is static; never interpolate file data into HTML.
  dlg.innerHTML=`<div class="p15-head"><div><p class="p15-kicker">科研排版</p><h2 id="panel15-title">多图拼版</h2></div>
    <p>把数据图与示意图拼成一张可编辑 SVG，原文件不变。</p></div>
  <div class="p15-layout"><section class="p15-controls">
    <label>子图布局<select id="panel15-preset"><option value="2x2">2 行 × 2 列</option><option value="1x3">1 行 × 3 列</option><option value="custom">自定义网格</option></select></label>
    <div class="p15-two" id="panel15-custom" hidden><label>行数<input id="panel15-rows" type="number" min="1" max="6" value="2"></label><label>列数<input id="panel15-cols" type="number" min="1" max="6" value="2"></label></div>
    <label>投稿栏宽<select id="panel15-paper"><option value="17.8">双栏 · 17.8 cm</option><option value="8.5">单栏 · 8.5 cm</option></select></label>
    <label>图框比例<select id="panel15-ratio"><option value="auto">随子图自动调整</option><option value="1">正方形 · 1:1</option><option value="1.3333333333">横向 · 4:3</option><option value="1.7777777778">宽屏 · 16:9</option></select></label>
    <label>字体<select id="panel15-font"><option value="">保留原图字体</option><option value="Arial, Helvetica, sans-serif">统一无衬线</option><option value="Georgia, serif">统一衬线</option></select></label>
    <label for="panel15-files">添加本地 SVG，可多选<input id="panel15-files" type="file" multiple accept=".svg,image/svg+xml"></label>
    <ol id="panel15-list" aria-label="子图顺序"></ol>
  </section><section class="p15-review" aria-label="拼版预览">
    <div class="p15-proof"><p id="panel15-empty">选择 SVG 后，在这里预览整张拼图</p><img id="panel15-image" alt="按所选栏宽排列的子图预览" hidden></div>
    <p id="panel15-detail" aria-live="polite"></p><p class="p15-help">角标自动对齐并锁定，可在图层中解锁。保持原图比例；空格不会拉伸其他子图。</p>
  </section></div>
  <label class="p15-consent" id="panel15-loss-wrap" hidden><input type="checkbox" id="panel15-loss">接受按 SVG 导入规则清理后显示的预览</label>
  <label class="p15-consent" id="panel15-dirty-wrap" hidden><input type="checkbox" id="panel15-dirty">我已保留当前修改，确认用拼版开始一张新图</label>
  <p id="panel15-status" role="status" aria-live="polite"></p><footer><button type="button" id="panel15-cancel">取消</button><button type="button" class="primary" id="panel15-create">生成拼版</button></footer>`;
  document.body.append(dlg);
  const D=k=>dlg.querySelector('#panel15-'+k);
  let items=[],model=null,previewURL='',loading=false,session=0,home=null;
  function open(){
    if(dlg.open)return; dispose();home=root;D('preset').value='2x2';D('rows').value='2';D('cols').value='2';D('paper').value='17.8';D('ratio').value='auto';D('font').value='';D('dirty').checked=false;
    dlg.showModal();redraw();D('files').focus();
  }
  function clearPreview(){
    D('image').removeAttribute('src');D('image').hidden=true;D('empty').hidden=false;
    if(previewURL){URL.revokeObjectURL(previewURL);previewURL='';}model=null;
  }
  function dispose(){session++;items=[];loading=false;home=null;D('files').value='';D('list').replaceChildren();D('status').textContent='';D('loss').checked=false;clearPreview();}
  function sync(){
    const needs=Boolean(globalThis.sketchHasUnsaved?.());
    D('dirty-wrap').hidden=!needs;
    const losses=items.reduce((sum,it)=>sum+it.stripped,0);
    D('loss-wrap').hidden=!losses;
    D('create').disabled=!model||loading||needs&&!D('dirty').checked||losses>0&&!D('loss').checked||root!==home;
  }
  function sizeOf(r){
    const b=r.viewBox.baseVal,w=svgIntrinsicLength(r.getAttribute('width'))||b.width,h=svgIntrinsicLength(r.getAttribute('height'))||b.height;
    if(![w,h].every(v=>Number.isFinite(v)&&v>0&&v<=1e7)||!Number.isFinite(w/h))throw Error('子图尺寸无效；请提供有效的 viewBox 或宽高。');
    return {w,h};
  }
  function arrangement(){
    const preset=D('preset').value,[rows,cols]=preset==='1x3'?[1,3]:preset==='2x2'?[2,2]:[D('rows').valueAsNumber,D('cols').valueAsNumber];
    if(![rows,cols].every(v=>Number.isInteger(v)&&v>=1&&v<=maxSide)||rows*cols>maxPanels)throw Error('每边 1–6 格，整张最多 16 格。');
    if(items.length>rows*cols)throw Error('子图数量超过当前格数；请增大网格或移除多余子图。');
    const paper=Number(D('paper').value),width=paper*96/2.54,margin=8,gap=6,labelH=15;
    const cellW=(width-margin*2-gap*(cols-1))/cols;
    const sorted=items.map(i=>i.w/i.h).sort((a,b)=>a-b);
    // Limit the automatic cell ratio; extreme tall/wide drawings still aspect-fit without cropping.
    const m=sorted.length>>1,ratio=D('ratio').value==='auto'?Math.min(3,Math.max(.5,sorted.length?(sorted.length%2?sorted[m]:(sorted[m-1]+sorted[m])/2):4/3)):Number(D('ratio').value);
    const artH=cellW/ratio,height=margin*2+rows*(labelH+artH)+gap*(rows-1);
    return {rows,cols,paper,width,height,margin,gap,labelH,cellW,artH};
  }
  function compose(opt){
    const {rows,cols,paper,width,height,margin,gap,labelH,cellW,artH}=opt;
    const out=svg('svg',{width:paper+'cm',height:digits(height*2.54/96)+'cm',viewBox:'0 0 '+digits(width)+' '+digits(height),'data-sketch-panel-grid':rows+'x'+cols});
    const outTitle=svg('title');outTitle.textContent='科研拼版';out.append(outTitle);
    const count=items.reduce((s,v)=>s+v.nodes+2,2);
    if(count>(globalThis.sketchNodeLimit||3500))throw Error('合图超过元素上限，请减少子图或简化路径。');
    const family=D('font').value, titles=[];
    for(let i=0;i<items.length;i++){
      const it=items[i],art=it.r.cloneNode(true);
      const uid=globalThis.sketchFragment.remap(art,out); // Rewrites defs, href, url references AND connector endpoint keys.
      const col=i%cols,row=Math.floor(i/cols),left=margin+col*(cellW+gap),top=margin+row*(labelH+artH+gap);
      const scale=Math.min(cellW/it.w,artH/it.h), tx=left+(cellW-it.w*scale)/2, ty=top+labelH+(artH-it.h*scale)/2;
      // Keep the nested SVG's original viewport and own aspect ratio (including percentages and nonzero origins).
      // The parent matrix is uniform; do not rewrite children or flatten text into paths.
      art.setAttribute('x','0');art.setAttribute('y','0');art.setAttribute('width',String(it.w));art.setAttribute('height',String(it.h));
      if(family)for(const n of art.querySelectorAll('text,tspan'))n.style.setProperty('font-family',family);
      const g=svg('g',{id:uid,'data-sketch-panel':String(i+1),'data-sketch-label':cleanLayerName(alphabet[i]+' · '+it.name),transform:'translate('+digits(tx)+' '+digits(ty)+') scale('+Number(scale.toPrecision(12))+')'});
      g.append(art);out.append(g);
      const lbl=svg('text',{x:digits(left),y:digits(top+11),'font-family':family||'Arial, Helvetica, sans-serif','font-size':12,'font-weight':700,fill:'#18232a','data-sketch-locked':'1','data-sketch-label':'角标 '+alphabet[i],'data-sketch-panel-label':alphabet[i]});
      lbl.textContent=alphabet[i];titles.push(lbl);
    }
    out.append(...titles);
    const source=xml.serializeToString(out);
    // Final validation applies to the aggregate including wrappers and labels, not just to individual sources.
    if(new Blob([source]).size>svgLimit)throw Error('合图超过当前文件大小上限；请缩小图片或减少子图。');
    const verified=cleaned(source);
    if(verified.stripped)throw Error('拼版生成了无法保留的属性，请简化子图后重试。');
    return {source:xml.serializeToString(verified.r),out:verified};
  }
  function renderList(){
    D('list').replaceChildren();items.forEach((it,i)=>{
      const li=el('li'),desc=el('span', alphabet[i]+' · '+it.name);
      const act=(t,help,fn)=>{const b=btn(t,()=>{if(loading)return;fn();D('status').textContent='';D('loss').checked=false;redraw();});b.setAttribute('aria-label',help+it.name);b.title=help;b.disabled=loading;return b;};
      const up=act('↑','上移 ',()=>[items[i-1],items[i]]=[items[i],items[i-1]]);up.disabled ||= i===0;
      const down=act('↓','下移 ',()=>[items[i+1],items[i]]=[items[i],items[i+1]]);down.disabled ||= i===items.length-1;
      li.append(desc,up,down,act('移除','移除 ',()=>items.splice(i,1)));D('list').append(li);
    });
  }
  function redraw(){
    clearPreview();D('custom').hidden=D('preset').value!=='custom';renderList();D('files').disabled=loading;
    try{
      const s=arrangement(),losses=items.reduce((n,it)=>n+it.stripped,0);
      D('detail').textContent=s.rows+' 行 × '+s.cols+' 列 · '+s.paper+' cm 宽 · 已放入 '+items.length+' / '+(s.rows*s.cols)+' 张'+(losses?' · 已清理 '+losses+' 项':'');
      if(items.length){
        model=compose(s);previewURL=URL.createObjectURL(new Blob([model.source],{type:'image/svg+xml'}));
        D('image').src=previewURL;D('image').hidden=false;D('empty').hidden=true;
      }
    }catch(e){D('detail').textContent=e.message;model=null;}
    sync();
  }
  D('files').onchange=async()=>{
    const files=Array.from(D('files').files),rev=session;D('files').value='';if(!files.length||loading)return;
    try {
      if(items.length+files.length>maxPanels)throw Error('每张拼版最多 16 份 SVG；本批没有添加。');
      if(items.reduce((n,it)=>n+it.bytes,0)+files.reduce((n,f)=>n+f.size,0)>svgLimit)throw Error('本批子图合计超过文件大小上限；请减少子图。');
      loading=true;D('files').disabled=true;D('status').textContent='正在本机读取并检查子图…';sync();renderList();
      const add=[];let totalNodes=items.reduce((sum,it)=>sum+it.nodes+2,2);
      for(const f of files){
        if(rev!==session)return;
        const text=await f.text();if(rev!==session)return;
        const result=globalThis.sketchFragment.prepare(text),{w,h}=sizeOf(result.r);
        const nodes=1+result.r.querySelectorAll('*').length;totalNodes+=nodes+2;if(totalNodes>(globalThis.sketchNodeLimit||3500))throw Error('合图超过元素上限；本批没有添加。');
        add.push({name:cleanLayerName(f.name.replace(/\.svg$/i,''))||'子图',r:result.r,w,h,nodes,stripped:result.stripped,bytes:f.size});
      }
      if(rev!==session)return;items.push(...add);D('loss').checked=false;D('status').textContent='已添加 '+add.length+' 张，可调整顺序和栏宽。';
    }catch(e){if(rev===session)D('status').textContent=e.message;}
    finally{if(rev===session){loading=false;redraw();}}
  };
  for(const key of ['preset','rows','cols','paper','ratio','font'])D(key).addEventListener('change',()=>{D('status').textContent='';redraw();});
  D('loss').onchange=sync;D('dirty').onchange=sync;
  D('create').onclick=()=>{
    if(!dlg.open)return;sync();if(D('create').disabled)return;
    // Installing as a new document (not an in-place snapshot) clears the previous native save binding.
    install(model.source,'科研拼版.svg',false,model.out);dlg.close();notify('已生成独立拼版。可继续编辑，也可在「导出」选择 600 DPI TIFF 或矢量 PDF。');
  };
  D('cancel').onclick=()=>dlg.close();dlg.addEventListener('close',dispose);
})();