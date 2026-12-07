/* Native SVG scientific primitives. The accessible toolbar/dialog and live
   drawing overlay stay outside the SVG document and never enter an export. */
;(()=>{
  'use strict';
  const stage=$('stage'),org=$('draw-tools');
  if(!stage||!org)return;
  const xmlText=v=>!/[^\u0009\u000a\u000d\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(v);
  const TYPES={
    diamond:['菱形','从外框一角拖到另一角；按 Shift 画等宽等高菱形。',false,'M8 2L14 8 8 14 2 8Z'],
    polygon:['多边形','依次点至少 3 个顶点，按 Enter 或「完成」。',true,'M2 12L4 4 11 2 14 9 9 14Z'],
    block:['等轴测块','从一角拖向另一角，生成可单独换色的三个面。',false,'M8 2L14 5V11L8 14 2 11V5ZM2 5L8 8 14 5M8 8V14'],
    polyline:['折线','依次点至少 2 个拐点，按 Enter 或「完成」。',true,'M2 13L5 5 9 10 14 3'],
    wave:['波浪光箭头','从光箭头的尾部拖向头部，带可修改的 hν 标签。',false,'M1 10Q3 4 6 8T10 8L15 8M12 5L15 8 12 11'],
    bezier:['贝塞尔弧线','依次点起点、控制点 1、控制点 2 和终点，生成平滑三次曲线。',true,'M2 13C3 3 10 13 14 3M2 13L4 4M10 11L14 3'],
    leader:['引线标注','从被标注位置向标签位置拖动，再输入文字。',false,'M2 13L7 7H15M10 3H15']
  };
  const list=Object.keys(TYPES),limit=96;
  const svg=(tag,attrs={})=>{const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;};
  const html=(tag,attrs={},s='')=>{const n=document.createElement(tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(s)n.textContent=s;return n;};
  const button=(id,s)=>html('button',{id,type:'button'},s);
  const nfmt=v=>Number(v.toPrecision(9)), pt=(x,y)=>({x,y}), add=(p,x,y)=>pt(p.x+x,p.y+y);
  const dist=(p,q)=>Math.hypot(q.x-p.x,q.y-p.y), clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const pointText=p=>nfmt(p.x)+' '+nfmt(p.y), coord=p=>nfmt(p.x)+','+nfmt(p.y);
  const kindKey='data-sketch-geometry',labelKey='data-sketch-geometry-label';
  const locked=n=>!!(n&&globalThis.sketchObjectPickBlocked?.(n));
  let mode=null,home=null,dragState=null,points=[],cursor=null,overlay=null,request=null;
  const pane=html('details',{id:'sgeo-tools'}), summary=html('summary',{},'科研图元');
  const buttons=html('div',{class:'sgeo-tools-row',role:'toolbar','aria-label':'科研图元'});
  const commands=html('div',{class:'sgeo-actions'}),finish=button('sgeo-finish','完成'),back=button('sgeo-back','撤上一个点'),center=button('sgeo-center','在中央添加'),cancel=button('sgeo-cancel','回到选择');
  const hint=html('p',{id:'sgeo-hint',role:'status','aria-live':'polite'});
  pane.append(summary,buttons,commands,hint);commands.append(center,back,finish,cancel);org.after(pane);
  let picks={};
  for(const type of list){
    const [name,tip,,d]=TYPES[type],b=button('sgeo-'+type,name);
    b.title=tip;b.setAttribute('aria-pressed','false');b.setAttribute('aria-describedby',hint.id);
    const icon=svg('svg',{viewBox:'0 0 16 16',width:16,height:16,'aria-hidden':'true',focusable:'false'});
    icon.append(svg('path',{d,fill:'none',stroke:'currentColor','stroke-width':1.25,'stroke-linecap':'round','stroke-linejoin':'round'}));
    b.prepend(icon);b.onclick=()=>mode===type?reset(true):begin(type);picks[type]=b;buttons.append(b);
  }
  const dlg=html('dialog',{id:'sgeo-label-dialog','aria-labelledby':'sgeo-label-heading'});
  dlg.innerHTML='<form id="sgeo-label-form"><h2 id="sgeo-label-heading">添加引线标注</h2><label for="sgeo-label-input">标注内容<input id="sgeo-label-input" maxlength="180" autocomplete="off" placeholder="例如：固化后裂纹" required></label><p id="sgeo-label-error" role="alert"></p><footer><button id="sgeo-label-cancel" type="button">取消</button><button id="sgeo-label-ok" type="submit" class="primary">添加标注</button></footer></form>';
  document.body.append(dlg);
  const el=k=>dlg.querySelector('#sgeo-'+k);
  const labEdit=html('fieldset',{id:'sgeo-label-inspector'});labEdit.innerHTML='<legend>科研标注</legend><label for="sgeo-edit-label">标注文字<input id="sgeo-edit-label" maxlength="180" placeholder="可替换文字或留空"></label><button type="button" id="sgeo-save-label">更新标注</button>';
  $('fields').after(labEdit);
  const inspect=k=>labEdit.querySelector('#sgeo-'+k);
  function labelOf(n){return n?.localName==='g'&&['leader','wave'].includes(n.getAttribute(kindKey))?[...n.children].find(t=>t.localName==='text'&&t.getAttribute(labelKey)==='1'):null;}
  function syncInspector(){const t=labelOf(selected);labEdit.hidden=!t;labEdit.disabled=locked(selected)||locked(t);inspect('edit-label').value=t?.textContent||'';}
  inspect('save-label').onclick=()=>{const t=labelOf(selected),v=inspect('edit-label').value.trim();
    if(!t||locked(selected)||locked(t)||t.childElementCount){notify('不能将含局部样式的标注替换为纯文字；请进入文字图层编辑。');return;}
    if(v.length>180||!xmlText(v)){notify('请输入可保存为 SVG 的标注文字。');return;}
    const before=current(),old=t.textContent;t.textContent=v;
    if(current().length>svgLimit){t.textContent=old;notify('保存后会超过文件大小上限。');return;}
    snap(before);refresh();syncInspector();notify('已更新标注文字，可撤销。');
  };
  new MutationObserver(syncInspector).observe($('selected'),{childList:true});syncInspector();
  function bnds(){
    const box=root?.viewBox.baseVal;
    if(box?.width>0&&box.height>0)return {x:box.x,y:box.y,w:box.width,h:box.height};
    const w=root?.clientWidth,h=root?.clientHeight;
    if(w>0&&h>0)return {x:0,y:0,w,h};
    throw Error('没有可绘制的画布。');
  }
  function mapEvent(e,box,inside){
    const m=root.getScreenCTM();if(!m)throw Error('无法定位画布。');
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());
    if(!Number.isFinite(p.x)||!Number.isFinite(p.y))throw Error('无法定位画布。');
    if(inside&&(p.x<box.x||p.y<box.y||p.x>box.x+box.w||p.y>box.y+box.h))return null;
    return pt(clamp(p.x,box.x,box.x+box.w),clamp(p.y,box.y,box.y+box.h));
  }
  const arrow=(end,d,w,h)=>svg('path',{d:'M'+pointText(end)+'L'+pointText(add(end,-d.x*h-d.y*w,-d.y*h+d.x*w))+'L'+pointText(add(end,-d.x*h+d.y*w,-d.y*h-d.x*w))+'Z',fill:'#285a64',stroke:'none'});
  const lineStyle=u=>({fill:'none',stroke:'#285a64','stroke-width':nfmt(u*.0048),'stroke-linecap':'round','stroke-linejoin':'round'});
  function figure(type,ps,box,s='',square=false){
    const a=ps[0],b=ps[ps.length-1],u=Math.min(box.w,box.h),diff=pt(b.x-a.x,b.y-a.y),distAB=dist(a,b),t=pt(diff.x/(distAB||1),diff.y/(distAB||1));
    if(type==='diamond'||type==='block'){
      let w=Math.abs(diff.x),h=Math.abs(diff.y);
      if(square){w=h=Math.min(w,h);}
      const x=a.x+(diff.x<0?-w:0),y=a.y+(diff.y<0?-h:0),c=x+w/2,m=y+h/2;
      if(type==='diamond')return svg('polygon',{points:[pt(c,y),pt(x+w,m),pt(c,y+h),pt(x,m)].map(coord).join(' '),fill:'#e2eaf6',stroke:'#42688e','stroke-width':nfmt(u*.0048),'stroke-linejoin':'round'});
      const g=svg('g'),at=(a,b)=>pt(x+w*a,y+h*b);
      const plane=(points,fill,name)=>svg('polygon',{points:points.map(([a,b])=>coord(at(a,b))).join(' '),fill,stroke:'#355567','stroke-width':nfmt(u*.0038),'stroke-linejoin':'round','data-sketch-label-default':name});
      g.append(
        plane([[0,.24],[.5,.48],[.5,1],[0,.76]],'#a8cdd5','左侧面'),
        plane([[.5,.48],[1,.24],[1,.76],[.5,1]],'#7aa5ba','右侧面'),
        plane([[.5,0],[1,.24],[.5,.48],[0,.24]],'#d7ecef','顶面'));
      return g;
    }
    if(type==='polygon'||type==='polyline'){
      return svg(type,{...lineStyle(u),points:ps.map(coord).join(' '),fill:type==='polygon'&&ps.length>=3?'#dceae3':'none'});
    }
    if(type==='bezier'){
      // The four editable geometric coordinates are stored directly in a native C segment.
      const d='M'+pointText(a)+(ps.length===4?' C'+ps.slice(1).map(pointText).join(' '):ps.slice(1).map(x=>'L'+pointText(x)).join(' '));
      return svg('path',{...lineStyle(u),d});
    }
    const g=svg('g'),lineColor='#285a64',size=u*.032;
    if(type==='wave'){
      const count=Math.max(2,Math.min(9,Math.round(distAB/(u*.12)))),length=distAB-Math.min(distAB*.28,u*.034),waveH=Math.min(u*.017,length/(count*4.7)),
        w=Math.min(u*.013,distAB*.14),h=Math.min(u*.039,distAB*.27);
      const act=(dx,dy)=>add(a,t.x*dx-t.y*dy,t.y*dx+t.x*dy);
      const segments=count*2,step=length/segments;
      let d='M'+pointText(a);
      for(let i=0;i<segments;i++){
        const z=i%2?waveH:-waveH;
        d+=' C'+[act(i*step+step*.23,z),act(i*step+step*.77,z),act((i+1)*step,0)].map(pointText).join(' ');
      }
      d+=' L'+pointText(b);
      const middle=act(distAB*.5,0);
      const label=svg('text',{x:nfmt(middle.x),y:nfmt(middle.y-size*.52-waveH),'text-anchor':'middle','font-size':nfmt(size),'font-family':'sans-serif',fill:lineColor,[labelKey]:'1','data-sketch-label-default':'光箭头标签'});
      label.textContent=s||'hν';
      g.append(svg('path',{...lineStyle(u),d,'data-sketch-label-default':'波浪线'}),arrow(b,t,w,h),label);
    }else{
      // a is the indicated detail. b is the label-side end of the elbow.
      const dx=diff.x<0?-1:1,tick=Math.min(u*.14,Math.max(u*.034,distAB*.27));
      const knee=add(b,-dx*tick,0),len=dist(a,knee),d=pt((a.x-knee.x)/(len||1),(a.y-knee.y)/(len||1));
      const start=add(b,dx*u*.014,size*.28),fitRight=start.x<box.x+box.w-u*.1,fitLeft=start.x>box.x+u*.1;
      const align=dx>0&&!fitRight?'end':dx<0&&!fitLeft?'start':dx>0?'start':'end';
      const label=svg('text',{x:nfmt(start.x),y:nfmt(start.y),'text-anchor':align,'font-size':nfmt(size),'font-family':'sans-serif',fill:lineColor,[labelKey]:'1','data-sketch-label-default':'标注文字'});
      label.textContent=s;
      const path=svg('path',{...lineStyle(u),d:'M'+pointText(a)+' L'+pointText(knee)+' L'+pointText(b),'data-sketch-label-default':'引线'});
      const head=len>u*.012?arrow(a,d,Math.min(u*.008,len*.2),Math.min(u*.024,len*.45)):svg('circle',{cx:nfmt(a.x),cy:nfmt(a.y),r:nfmt(u*.005),fill:lineColor});
      g.append(path,head,label);
    }
    return g;
  }
  function describe(){
    commands.hidden=!mode;for(const [k,b] of Object.entries(picks))b.setAttribute('aria-pressed',String(k===mode));
    finish.hidden=!mode||!['polygon','polyline'].includes(mode);
    finish.disabled=!mode||points.length<(mode==='polygon'?3:2);
    back.hidden=!mode||!TYPES[mode][2];back.disabled=!points.length;
    hint.textContent=mode?TYPES[mode][1]+(TYPES[mode][2]?' 已点 '+points.length+' 点。':'')+' Esc 取消。':'用来画科研示意图。拖拽画图形，也可直接点「在中央添加」。';
  }
  const clearOverlay=()=>{overlay?.remove();overlay=null;};
  function release(){const d=dragState;dragState=null;try{if(d&&stage.hasPointerCapture(d.id))stage.releasePointerCapture(d.id);}catch{/* lost already */}}
  function reset(message=false){
    if(!mode&&!request)return;
    release();clearOverlay();mode=null;home=null;points=[];cursor=null;request=null;
    if(dlg.open)dlg.close();
    if(/^science-/.test(stage.dataset.drawTool||'')){
      stage.dataset.drawTool='select';org.querySelector('[data-tool=select]')?.setAttribute('aria-pressed','true');
    }
    describe();if(message)notify('已回到选择工具；未完成图形没有写入。');
  }
  function begin(k){
    globalThis.sketchDrawingCancel?.();globalThis.sketchConnectorReset?.();globalThis.sketchLayoutCancelMode?.();
    mode=k;home=root;pane.open=true;stage.dataset.drawTool='science-'+k;
    org.querySelector('[data-tool=select]')?.setAttribute('aria-pressed','false');describe();
  }
  const prior=globalThis.sketchDrawingCancel;globalThis.sketchDrawingCancel=(...args)=>{reset();return prior?.(...args);};
  org.addEventListener('click',e=>{if(e.target.closest('[data-tool]'))reset();},true);
  pane.addEventListener('toggle',()=>{if(!pane.open&&mode)reset();});
  function commit(k,ps,box,s,square){
    if(home!==root||root?.getAttribute('data-sketch-locked')==='1')throw Error('图稿已切换或锁定。');
    const n=figure(k,ps,box,s,square),exists=new Set([root.id,...[...root.querySelectorAll('[id]')].map(e=>e.id)]);
    let serial=1,base=TYPES[k][0];while(exists.has(base+serial)||document.getElementById(base+serial))serial++;
    n.id=base+serial;n.setAttribute(kindKey,k);if(n.localName==='g')n.setAttribute('data-sketch-editor-group','1');
    const before=current();
    if(root.querySelectorAll('*').length+n.querySelectorAll('*').length+2>globalThis.sketchNodeLimit||before.length+xml.serializeToString(n).length+8>svgLimit)throw Error('添加后会超过 SVG 大小或元素上限。');
    root.append(n);snap(before);reset();select(n);notify('已添加'+TYPES[k][0]+'，可继续编辑或撤销。');
  }
  function askLeader(ps,box){request={doc:home,ps,box};el('label-input').value='';el('label-error').textContent='';dlg.showModal();el('label-input').focus();}
  function tryCommit(k,ps,box,square=false){if(k==='leader'){askLeader(ps,box);return;}commit(k,ps,box,'',square);}
  el('label-cancel').onclick=()=>{reset();notify('已取消引线标注。');};dlg.addEventListener('cancel',e=>{e.preventDefault();reset(true);});
  el('label-form').onsubmit=e=>{e.preventDefault();const r=request,s=el('label-input').value.trim();
    if(!r||root!==r.doc){reset();return;}
    if(!s||s.length>180||!xmlText(s)){el('label-error').textContent='请输入 1–180 个可保存为 SVG 的字符。';return;}
    try{commit('leader',r.ps,r.box,s);}catch(ex){el('label-error').textContent=ex.message;}
  };
  function finishShape(){if(!['polygon','polyline'].includes(mode))return;
    const min=mode==='polygon'?3:2;
    if(points.length<min){notify('至少需要 '+min+' 个不同的点。');return;}
    // Reject nearly collinear polygons rather than exporting a visually empty shape.
    const a=points[0],idx=points.findIndex(p=>dist(a,p)>1e-9),p=points[idx];
    if(mode==='polygon'&&(!p||!points.some(q=>Math.abs((p.x-a.x)*(q.y-a.y)-(p.y-a.y)*(q.x-a.x))>Math.max(1e-9,dist(a,p)*.00001)))){notify('多边形不能全部落在同一条直线上。');return;}
    try{commit(mode,points,bnds());}catch(ex){notify(ex.message);}
  }
  function undoPoint(){if(!mode||!TYPES[mode][2]||!points.length)return;points.pop();cursor=null;describe();paint();}
  finish.onclick=finishShape;back.onclick=undoPoint;cancel.onclick=()=>reset(true);
  center.onclick=()=>{
    if(!mode)return;
    try{
      const b=bnds(),c=pt(b.x+b.w/2,b.y+b.h/2),u=Math.min(b.w,b.h),a=add(c,-u*.19,-u*.12),z=add(c,u*.19,u*.12);
      const p=mode==='polygon'?[a,add(c,u*.08,-u*.15),z,add(c,-u*.07,u*.13)]:
        mode==='polyline'?[a,add(c,-u*.04,u*.09),add(c,u*.08,-u*.10),z]:
        mode==='bezier'?[a,add(c,-u*.30,u*.15),add(c,u*.34,-u*.12),z]:
        mode==='wave'?[pt(a.x,c.y),pt(z.x,c.y)]:[a,z];
      tryCommit(mode,p,b);
    }catch(ex){notify(ex.message);}
  };
  function paint(square=false){
    if(!mode||home!==root){clearOverlay();return;}
    const m=root.getScreenCTM();if(!m){clearOverlay();return;}
    const b=bnds(),clicky=TYPES[mode][2];
    const ps=clicky?[...points,...(cursor&&points.length<(mode==='bezier'?4:limit)&&(!points.length||dist(cursor,points.at(-1))>.0001)?[cursor]:[])]:dragState&&cursor?[dragState.start,cursor]:[];
    if(ps.length<1){clearOverlay();return;}
    if(!overlay){overlay=svg('svg',{class:'sgeo-preview','aria-hidden':'true'});document.body.append(overlay);}
    const g=svg('g',{transform:'matrix('+[m.a,m.b,m.c,m.d,m.e,m.f].join(' ')+')',opacity:'.74'}),u=Math.min(b.w,b.h);
    if(ps.length>1&&dist(ps[0],ps[1])>1e-9)g.append(figure(mode,ps,b,mode==='leader'?'标注':'',square));
    if(mode==='bezier'&&ps.length===4){g.append(svg('path',{d:'M'+pointText(ps[0])+'L'+pointText(ps[1])+' M'+pointText(ps[2])+'L'+pointText(ps[3]),stroke:'#49718f',fill:'none','stroke-width':nfmt(u*.0018),'stroke-dasharray':nfmt(u*.005)+' '+nfmt(u*.004)}));}
    if(clicky)for(const p of points)g.append(svg('circle',{cx:nfmt(p.x),cy:nfmt(p.y),r:nfmt(u*.007),fill:'#f2fbff',stroke:'#285f82','stroke-width':nfmt(u*.0023)}));
    overlay.replaceChildren(g);
  }
  const intercept=e=>{if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();};
  stage.addEventListener('pointerdown',e=>{
    if(!mode||e.button!==0||e.isPrimary===false||request||dragState)return;
    intercept(e);
    try{
      const b=bnds(),p=mapEvent(e,b,true);if(!p){notify('请在画布内绘制。');return;}
      dragState={id:e.pointerId,start:p,x:e.clientX,y:e.clientY,box:b};cursor=p;
      try{stage.setPointerCapture(e.pointerId);}catch{/* synthetic event */}
    }catch(ex){notify(ex.message);}
  },true);
  stage.addEventListener('pointermove',e=>{
    if(!mode||request||(dragState&&dragState.id!==e.pointerId))return;
    if(!dragState&&!TYPES[mode][2])return;
    if(dragState)intercept(e);
    try{cursor=mapEvent(e,dragState?.box||bnds(),!dragState);paint(e.shiftKey);}
    catch(ex){release();clearOverlay();notify(ex.message);}
  },true);
  stage.addEventListener('pointerup',e=>{
    const d=dragState;if(!mode||d?.id!==e.pointerId)return;
    intercept(e);release();
    try{
      const end=mapEvent(e,d.box,false),k=mode,follow=TYPES[k][2],r=dist(pt(e.clientX,e.clientY),pt(d.x,d.y));
      if(follow){
        if(r>=7){notify('这个工具需要逐个点击顶点，不用拖动。');return;}
        if(points.length&&dist(points.at(-1),d.start)<Math.min(d.box.w,d.box.h)*.0001)return;
        if(points.length===limit){notify('最多 '+limit+' 个顶点，请先完成。');return;}
        points.push(d.start);cursor=null;describe();
        if(k==='bezier'&&points.length===4){
          if(dist(points[0],points[3])<Math.min(d.box.w,d.box.h)*.0001){notify('贝塞尔弧线的起点和终点不可重合。');points.pop();describe();paint();return;}
          commit(k,points,d.box);
        }else paint();
      }else{
        cursor=null;clearOverlay();
        if(r<6||(['diamond','block'].includes(k)&&(Math.abs(e.clientX-d.x)<3||Math.abs(e.clientY-d.y)<3))){notify('拖动范围太小，未添加图形。');return;}
        tryCommit(k,[d.start,end],d.box,e.shiftKey);
      }
    }catch(ex){notify(ex.message);}
  },true);
  stage.addEventListener('dblclick',e=>{if(mode&&!request){intercept(e);finishShape();}},true);
  function lost(e){if(dragState?.id===e.pointerId){release();cursor=null;paint();}}
  stage.addEventListener('pointercancel',lost,true);stage.addEventListener('lostpointercapture',lost,true);
  window.addEventListener('blur',()=>{release();cursor=null;if(mode)paint();});
  window.addEventListener('sketch-viewport-change',()=>{if(mode)paint();});
  window.addEventListener('keydown',e=>{
    if(!mode||request||e.target?.closest?.('input,textarea,select,dialog,[contenteditable=true]')||document.querySelector('dialog[open]'))return;
    if(e.key==='Escape'){intercept(e);reset(true);}
    if(e.key==='Backspace'&&TYPES[mode][2]){intercept(e);undoPoint();}
    if(e.key==='Enter'&&['polygon','polyline'].includes(mode)&&(!e.target.closest?.('button')||Object.values(picks).includes(e.target))){intercept(e);finishShape();}
  },true);
  describe();
})();