/* Scientific batch workspace. All previews are detached. A canvas apply is a
   single undoable edit; multi-file mode only exports new copies. */
;(() => {
  'use strict';
  const api=globalThis.sketchScienceBatch,nav=document.querySelector('header>nav');if(!api||!nav)return;
  const btn=document.createElement('button');btn.type='button';btn.id='science-batch';btn.textContent='批量整理';btn.setAttribute('aria-haspopup','dialog');btn.setAttribute('aria-controls','sb-workspace');nav.append(btn);
  const dlg=document.createElement('dialog');dlg.id='sb-workspace';dlg.setAttribute('aria-labelledby','sb-title');
  // Static application chrome only. Filenames, text and rules use textContent/value.
  dlg.innerHTML='<div class="sb-head"><div><p class="sb-kicker">图稿工具 / BATCH STUDIO</p><h2 id="sb-title">批量整理</h2><p class="sb-lead">一套规则，先看差异，再决定是否应用。</p></div><button type="button" id="sb-x" aria-label="关闭批量整理">关闭</button></div>'+
    '<div class="sb-scope" role="group" aria-label="处理范围"><button type="button" id="sb-canvas-mode" aria-pressed="true">当前画布</button><button type="button" id="sb-files-mode" aria-pressed="false">一组 SVG 文件</button></div>'+
    '<section id="sb-file-pane" hidden><label for="sb-files">选择本机 SVG 文件（最多 20 份）</label><input id="sb-files" type="file" accept=".svg,image/svg+xml" multiple><p id="sb-file-status" class="sb-hint">不会打开或覆盖这些文件。</p></section>'+
    '<div class="sb-rules"><div class="sb-rule"><label class="sb-toggle"><input type="checkbox" id="sb-font">字号规整</label><label class="sb-detail" for="sb-levels">5 级字阶 · SVG px<input id="sb-levels" type="text" spellcheck="false"></label></div>'+
    '<div class="sb-rule"><label class="sb-toggle"><input type="checkbox" id="sb-color">调色板吸附</label><label class="sb-detail" for="sb-palette">6 个主题色 · #RRGGBB<input id="sb-palette" type="text" spellcheck="false"></label><div id="sb-swatches" class="sb-swatches" role="group" aria-label="点选六个主题色"></div><label class="sb-mini"><input type="checkbox" id="sb-gray" checked>保留黑白和灰阶</label></div>'+
    '<div class="sb-rule"><label class="sb-toggle"><input type="checkbox" id="sb-grid">网格对齐</label><label class="sb-detail" for="sb-step">步长 · SVG 用户单位<input type="number" id="sb-step" min=".001" max="10000" step="any"></label></div>'+
    '<div class="sb-rule"><label class="sb-toggle"><input type="checkbox" id="sb-term">统一术语</label><div class="sb-terms"><label class="sb-detail" for="sb-from">查找<input id="sb-from" maxlength="100" type="text" placeholder="旧术语"></label><label class="sb-detail" for="sb-to">替换为<input id="sb-to" maxlength="100" type="text" placeholder="新术语"></label></div></div></div>'+
    '<details class="sb-notes"><summary>规则边界与 Agent 交换格式</summary><p>字阶按最接近的绝对字号匹配，pt 折算后匹配。只改已有声明，继承关系、相对字号保留。颜色按视觉距离匹配；渐变、透明度颜色、图片与共享定义不改。科研图的颜色可能代表数据，提交前请核对图例。</p><p>网格只吸附矩形/文字等的明确定位点和线段端点，不改路径数据、尺寸、裁剪区、非恒等变换与连接节点；坐标是原 SVG 单位，不是屏幕像素。术语按字面、区分大小写；不改 ID、注释、路径字形。影响逐字定位的替换会跳过。</p><label for="sb-json">规则 JSON（复制给 Agent，或粘回它给的规则）</label><textarea id="sb-json" spellcheck="false" rows="3"></textarea><div class="sb-actions-small"><button type="button" id="sb-export-rule">从表单生成 JSON</button><button type="button" id="sb-import-rule">读入 JSON 到表单</button></div></details>'+
    '<div id="sb-feedback" role="status" aria-live="polite"></div><div id="sb-result" hidden><div class="sb-review-head"><h3>预览差异</h3><strong id="sb-total"></strong></div><div id="sb-docs"></div><section id="sb-inspect" hidden><div class="sb-side-by-side"><figure><figcaption>整理前 · 静态图</figcaption><img id="sb-before" alt="整理前静态预览"></figure><figure><figcaption>整理后 · 待确认</figcaption><img id="sb-after" alt="整理后静态预览"></figure></div><p id="sb-breakdown"></p><ul id="sb-changes"></ul><p id="sb-skips" class="sb-hint"></p></section></div>'+
    '<footer><button type="button" id="sb-preview">预览差异</button><button type="button" class="primary" id="sb-commit" disabled>应用到画布</button></footer>';
  document.body.append(dlg);
  const el=id=>dlg.querySelector('#sb-'+id),by=(id,fn)=>el(id).addEventListener('click',fn),keyNames={font:'字号',color:'颜色',grid:'网格',term:'术语'};
  const feedback=(s='',error=false)=>{el('feedback').textContent=s;el('feedback').classList.toggle('sb-error',error);};
  let mode='canvas',state=null,epoch=0,urls=[],active=-1;
  function cleanupImages(){
    el('before').removeAttribute('src');el('after').removeAttribute('src');
    for(const u of urls)URL.revokeObjectURL(u);urls=[];
  }
  function invalidate(s=''){
    epoch++;state=null;active=-1;cleanupImages();el('docs').replaceChildren();el('inspect').hidden=true;el('result').hidden=true;
    el('commit').disabled=true;feedback(s);
  }
  const swatches=Array.from({length:6},(_,i)=>{
    const picker=document.createElement('input');picker.type='color';picker.setAttribute('aria-label','主题色 '+(i+1));picker.title='主题色 '+(i+1);el('swatches').append(picker);
    picker.addEventListener('input',()=>{el('palette').value=swatches.map(s=>s.value.toUpperCase()).join(', ');invalidate();toggleFields();});return picker;
  });
  function toggleFields(){
    const colors=el('palette').value.trim().split(/[\s，,;；]+/).filter(Boolean);
    swatches.forEach((s,i)=>{s.disabled=!el('color').checked;if(/^#[0-9a-f]{6}$/i.test(colors[i]||''))s.value=colors[i];});
    el('levels').disabled=!el('font').checked;el('palette').disabled=el('gray').disabled=!el('color').checked;
    el('step').disabled=!el('grid').checked;el('from').disabled=el('to').disabled=!el('term').checked;
  }
  function setForm(r){
    for(const k of Object.keys(keyNames))el(k).checked=!!r[k].on;
    el('levels').value=r.font.levels.join(', ');el('palette').value=r.color.palette.join(', ');el('gray').checked=r.color.keepGray;
    el('step').value=r.grid.step;el('from').value=r.term.from;el('to').value=r.term.to;toggleFields();
  }
  function readForm(){
    const split=s=>s.trim().split(/[\s，,;；]+/).filter(Boolean);
    const r=api.defaults();
    for(const k of Object.keys(keyNames))r[k].on=el(k).checked;
    if(r.font.on)r.font.levels=split(el('levels').value).map(Number);
    if(r.color.on){r.color.palette=split(el('palette').value);r.color.keepGray=el('gray').checked;}
    if(r.grid.on)r.grid.step=Number(el('step').value);
    if(r.term.on){r.term.from=el('from').value;r.term.to=el('to').value;}
    return api.normalize(r);
  }
  function scope(to){
    mode=to;el('canvas-mode').setAttribute('aria-pressed',String(to==='canvas'));el('files-mode').setAttribute('aria-pressed',String(to==='files'));
    el('file-pane').hidden=to!=='files';el('commit').textContent=to==='files'?'打包下载新副本':'应用到画布';invalidate();
  }
  by('canvas-mode',()=>scope('canvas'));by('files-mode',()=>scope('files'));
  by('x',()=>dlg.close());dlg.addEventListener('close',()=>{invalidate();el('files').value='';el('file-status').textContent='不会打开或覆盖这些文件。';btn.focus();});
  el('files').addEventListener('change',()=>{invalidate();el('file-status').textContent='已选择 '+el('files').files.length+' 个文件。原文件和当前画布均不会改变。';});
  for(const id of ['font','levels','color','palette','gray','grid','step','term','from','to'])el(id).addEventListener('input',()=>{invalidate();toggleFields();});
  by('export-rule',()=>{
    try{el('json').value=JSON.stringify(readForm(),null,2);feedback('规则 JSON 已生成；不含图稿、文字内容（替换词除外）或文件。');}
    catch(e){feedback(e.message,true);}
  });
  by('import-rule',()=>{
    try{const data=el('json').value;if(data.length>10000)throw Error('规则 JSON 过长。');const r=api.normalize(JSON.parse(data));setForm(r);invalidate('已读入规则。请先预览，不会直接应用。');}
    catch(e){feedback(e.message,true);}
  });
  const sumChange=rec=>rec.plan?.changes.length||0;
  function eligible(d){return !d.error&&sumChange(d)>0&&(!d.loss||d.consent);}
  const serial=n=>xml.serializeToString(n);
  function outName(raw,used){
    let name=String(raw).replace(/\.svg$/i,'').normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001F\u007f\u202a-\u202e\u2066-\u2069]/g,'_').replace(/[. ]+$/,'').trim();
    name=Array.from(name||'图稿').slice(0,66).join('');if(/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name))name='图-'+name;
    let n=name+'-整理.svg',i=1;while(used.has(n.toLocaleLowerCase()))n=name+'-整理-'+(++i)+'.svg';used.add(n.toLocaleLowerCase());return n;
  }
  function reviewDoc(name,src,recipe,outFilename){
    if(new Blob([src]).size>4*1024*1024)throw Error('单份 SVG 超过 4 MiB。');
    const clean=cleaned(src),before=serial(clean.r),planned=api.plan(clean.r,recipe),after=serial(planned.r);
    if(after.length>svgLimit||new Blob([after]).size>4*1024*1024)throw Error('整理后 SVG 超过 4 MiB；请拆分处理。');
    return {name,before,after,plan:planned,loss:clean.stripped,consent:false,outFilename};
  }
  function singleDoc(recipe){
    const before=current(),planned=api.plan(root,recipe),after=serial(planned.r);
    if(after.length>svgLimit||new Blob([after]).size>4*1024*1024)throw Error('整理后 SVG 超出 4 MiB。');
    return {name:base||'当前画布',before,after,plan:planned,loss:0,consent:true};
  }
  function summarize(){
    if(!state)return;
    const docs=state.docs,affected=docs.filter(d=>sumChange(d)>0),include=docs.filter(eligible),count=include.reduce((sum,d)=>sum+sumChange(d),0);
    const errors=docs.filter(d=>d.error).length,pending=affected.filter(d=>d.loss&&!d.consent).length;
    el('total').textContent=mode==='files'?include.length+' / '+docs.length+' 份将导出 · '+count+' 处变更':count+' 处变更';
    el('commit').disabled=!count;
    el('commit').textContent=mode==='files'?'下载 '+include.length+' 份新副本（ZIP）':'应用 '+count+' 处到画布';
    let msg=mode==='files'?'只打包命中并确认的图稿；未命中的不生成副本。':'预览尚未写入画布；应用后可一次撤销。';
    if(errors)msg+=' '+errors+' 份无法读取，已排除。';if(pending)msg+=' '+pending+' 份会丢失静态内容，需要单独确认。';
    feedback(msg,false);
  }
  function formatChange(c){
    const cut=s=>s.length>58?s.slice(0,55)+'…':s;
    return (keyNames[c.type]||c.type)+' · '+c.label+'：'+cut(c.from)+' → '+cut(c.to)+(c.kind==='text'?'':' ['+c.k+']');
  }
  function inspect(idx){
    active=idx;cleanupImages();const doc=state?.docs[idx];if(!doc||doc.error){el('inspect').hidden=true;return;}
    el('docs').querySelectorAll('button[data-index]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.index===String(idx))));
    el('inspect').hidden=false;
    for(const [id,data] of [['before',doc.before],['after',doc.after]]){
      const url=URL.createObjectURL(new Blob([data],{type:'image/svg+xml;charset=utf-8'}));urls.push(url);el(id).src=url;
    }
    const p=doc.plan;
    el('breakdown').textContent=doc.name+' · '+p.touched+' 个对象，'+Object.entries(p.counts).filter(([k,v])=>v>0).map(([k,v])=>keyNames[k]+' '+v+' 处').join('、')+(p.replacements?'（替换 '+p.replacements+' 次）':'');
    const list=el('changes');list.replaceChildren();
    for(const c of p.changes.slice(0,24)){const li=document.createElement('li');li.textContent=formatChange(c);list.append(li);}
    if(p.changes.length>24){const more=document.createElement('li');more.textContent='另有 '+(p.changes.length-24)+' 处；这里列出前 24 处。';list.append(more);}
    const notes=Object.entries(p.skipped).map(([k,v])=>k+' '+v+' 处');
    el('skips').textContent=notes.length?'跳过或保留：'+notes.join('；')+'。':'';
  }
  function render(){
    const host=el('docs');host.replaceChildren();el('result').hidden=false;
    state.docs.forEach((d,i)=>{
      const row=document.createElement('div');row.className='sb-doc';
      const pick=document.createElement('button');pick.type='button';pick.dataset.index=String(i);pick.disabled=!!d.error;pick.setAttribute('aria-pressed','false');
      pick.textContent=d.name+' · '+(d.error?'已排除':(sumChange(d)?sumChange(d)+' 处变更':'未命中'));pick.addEventListener('click',()=>inspect(i));row.append(pick);
      if(d.error){const txt=document.createElement('span');txt.className='sb-error';txt.textContent=d.error;row.append(txt);}
      else if(d.loss){
        const l=document.createElement('label'),box=document.createElement('input');box.type='checkbox';box.checked=!!d.consent;box.disabled=!sumChange(d);l.className='sb-mini sb-loss';
        box.addEventListener('change',()=>{d.consent=box.checked;summarize();});l.append(box,document.createTextNode('导入将忽略 '+d.loss+' 处内容；接受仅导出静态副本'));row.append(l);
      }
      host.append(row);
    });
    const idx=state.docs.findIndex(d=>!d.error&&sumChange(d));const first=idx===-1?state.docs.findIndex(d=>!d.error):idx;
    if(first>=0)inspect(first);summarize();
  }
  async function preview(){
    invalidate();const rev=epoch;let recipe;
    try{
      recipe=readForm();
      if(mode==='canvas'){const d=singleDoc(recipe);state={docs:[d],ref:root,start:d.before,recipe:JSON.stringify(recipe)};render();return;}
      const picks=Array.from(el('files').files);if(!picks.length)throw Error('请先选择一组本机 SVG。');
      if(picks.length>20||picks.reduce((sum,f)=>sum+f.size,0)>24*1024*1024)throw Error('每批最多 20 份、原文件合计不超过 24 MiB，请分批选择。');
      const docs=[],used=new Set();
      for(const [i,f] of picks.entries()){
        if(rev!==epoch||!dlg.open)return;feedback('正在整理 '+(i+1)+' / '+picks.length+'：'+f.name);
        if(f.size>4*1024*1024){docs.push({name:f.name,error:'单份上限 4 MiB。'});continue;}
        try{
          const src=await f.text();if(rev!==epoch||!dlg.open)return;
          docs.push(reviewDoc(f.name,src,recipe,outName(f.name,used)));
        }catch(e){docs.push({name:f.name,error:e.message||'无法导入。'});}
        await new Promise(ok=>setTimeout(ok,0));
      }
      if(rev!==epoch||!dlg.open)return;
      state={docs,recipe:JSON.stringify(recipe)};render();
    }catch(e){if(rev===epoch)feedback(e.message||'无法预览。',true);}
  }
  by('preview',preview);
  by('commit',()=>{
    try{
      if(!state)throw Error('请先预览。');
      if(JSON.stringify(readForm())!==state.recipe){invalidate('规则已变，请重新预览。');return;}
      const docs=state.docs.filter(eligible);if(!docs.length)throw Error('没有可应用的变更。');
      if(mode==='canvas'){
        if(root!==state.ref||current()!==state.start){invalidate('画布已变，请重新预览。');return;}
        const d=docs[0],before=state.start;api.applyPlan(root,d.plan);snap(before);refresh();dlg.close();
        notify('批量整理已应用 '+sumChange(d)+' 处，可一次撤销。');
      }else{
        const blob=api.zipFiles(docs.map(d=>({name:d.outFilename,svg:d.after})));
        save(blob,'zip','SVG-整理副本.zip');feedback('已生成 '+docs.length+' 份整理后的 SVG；原文件与当前画布均未修改。');
      }
    }catch(e){feedback(e.message||'未能完成。',true);}
  });
  setForm(api.defaults());btn.addEventListener('click',()=>{scope('canvas');dlg.showModal();el('canvas-mode').focus();});
})();
