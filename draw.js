/* Offline SVG primitives. The drag overlay is HTML UI, never an SVG document child. */
;(() => {
  'use strict';
  const host = $('draw-tools'), stage = $('stage');
  if (!host || !stage) return;
  const html = name => document.createElement(name);
  const svg = name => document.createElementNS(NS, name);
  const put = (node, attrs) => {
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    return node;
  };
  const text = (node, value) => (node.textContent = value, node);
  const names = {select:'选择', rect:'矩形', ellipse:'椭圆', arrow:'箭头', text:'文字'};
  const hints = {
    select:'点选图形即可改属性，拖动可移动。',
    rect:'按住画布并拖出矩形。松手完成，Esc 取消。',
    ellipse:'从一角向另一角拖出椭圆。松手完成，Esc 取消。',
    arrow:'从箭尾拖向箭头。松手完成，Esc 取消。',
    text:'点击画布上的起始位置，然后输入文字。'
  };
  const icons = {
    select:'M4 2l10 8-5 1 2 5-2 1-2-5-3 3z',
    rect:'M3 4h12v10H3z',
    ellipse:'M15.5 9a6.5 4.8 0 1 1-13 0 6.5 4.8 0 1 1 13 0z',
    arrow:'M2.5 14.5l12-11m-7 0h7v7',
    text:'M2.5 4V2.8h13V4M9 3v12m-3 0h6'
  };
  const group = put(html('div'), {class:'draw-tool-group', role:'toolbar', 'aria-label':'绘图工具'});
  const hint = put(html('span'), {class:'draw-hint', id:'draw-hint'});
  const center = text(put(html('button'), {type:'button', id:'draw-center', class:'draw-center'}), '在中央添加');
  const buttons = new Map();
  host.classList.add('sketch-draw-tools');
  for (const key of Object.keys(names)) {
    const b = put(html('button'), {type:'button', id:'draw-'+key, 'data-tool':key, class:'draw-tool',
      'aria-pressed':'false', 'aria-label':names[key], title:hints[key]});
    const icon = put(svg('svg'), {viewBox:'0 0 18 18', width:16, height:16, 'aria-hidden':'true', focusable:'false'});
    icon.append(put(svg('path'), {d:icons[key], fill:'none', stroke:'currentColor','stroke-width':1.5,
      'stroke-linejoin':'round','stroke-linecap':'round'}));
    b.append(icon, document.createTextNode(names[key])); group.append(b); buttons.set(key,b);
    b.addEventListener('click', () => setTool(key));
  }
  host.replaceChildren(group, center, hint);
  group.addEventListener('keydown', e => {
    const keys = [...buttons.keys()], i = keys.indexOf(e.target.dataset.tool);
    if (i < 0 || !['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? keys.length-1 :
      (i + (e.key === 'ArrowRight' ? 1 : -1) + keys.length) % keys.length;
    for (const [k,b] of buttons) b.tabIndex = k === keys[j] ? 0 : -1;
    buttons.get(keys[j]).focus();
  });

  const dialog = put(html('dialog'), {id:'draw-text-dialog', class:'sketch-draw-modal', 'aria-labelledby':'draw-text-title'});
  const form = html('form'), heading = text(put(html('h2'), {id:'draw-text-title'}), '添加文字');
  const lab = text(put(html('label'), {for:'draw-text-value'}), '文字内容');
  const input = put(html('input'), {id:'draw-text-value', type:'text', maxlength:500, required:'',
    autocomplete:'off', placeholder:'例如：照光后'});
  lab.append(input);
  const err = put(html('p'), {class:'draw-error', role:'alert'});
  const foot = html('footer'), cancel = text(put(html('button'), {type:'button', id:'draw-text-cancel'}), '取消');
  const apply = text(put(html('button'), {type:'submit', id:'draw-text-apply', class:'primary'}), '添加文字');
  foot.append(cancel,apply); form.append(heading,lab,err,foot); dialog.append(form); document.body.append(dialog);
  let tool = 'select', active = null, textSpot = null;
  function setTool(key) {
    stopDrag();
    tool = key; stage.dataset.drawTool = key;
    for (const [k,b] of buttons) { b.setAttribute('aria-pressed', String(k === key)); b.tabIndex = k === key ? 0 : -1; }
    center.hidden = key === 'select'; center.title = '不用拖动，在画布中央添加' + names[key];
    hint.textContent = hints[key];
  }
  function stopDrag() {
    const d = active; active = null;
    if (!d) return;
    d.overlay?.remove();
    try { if (stage.hasPointerCapture(d.id)) stage.releasePointerCapture(d.id); } catch { /* already released */ }
  }
  function reset() {
    textSpot = null;
    if (dialog.open) dialog.close();
    setTool('select');
  }
  globalThis.sketchDrawingCancel = reset;
  cancel.addEventListener('click', () => {reset(); notify('已取消添加文字。');});
  dialog.addEventListener('cancel', e => {e.preventDefault(); reset(); notify('已取消添加文字。');});
  dialog.addEventListener('close', () => {if (!dialog.open) textSpot = null;});
  function startText(p, centered) {
    textSpot = {doc:root, p, centered}; input.value = ''; err.textContent = '';
    dialog.showModal(); input.focus();
  }
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (!textSpot || root !== textSpot.doc) { reset(); return; }
    const v = input.value.trim();
    if (!v || v.length > 500 || /[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(v)) {
      err.textContent = '请输入 1 至 500 个可保存为 SVG 的文字字符。'; input.focus(); return;
    }
    try {
      const n = makeNode('text', textSpot.p, textSpot.p, bounds(), textSpot.centered);
      n.textContent = v;
      commit(n, 'text');
      textSpot = null; dialog.close();
    } catch (ex) { err.textContent = ex.message; }
  });

  // getScreenCTM accounts for viewBox origin, aspect-ratio alignment, scaling and CSS layout.
  function bounds() {
    const v = root.viewBox?.baseVal;
    if (v && [v.x,v.y,v.width,v.height].every(Number.isFinite) && v.width > 0 && v.height > 0)
      return {x:v.x,y:v.y,w:v.width,h:v.height};
    const w = root.clientWidth || root.width?.baseVal.value, h = root.clientHeight || root.height?.baseVal.value;
    if (!(Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0)) throw Error('当前画布没有可绘制的尺寸。');
    return {x:0,y:0,w,h};
  }
  const clamp = (x, lo, hi) => Math.max(lo,Math.min(hi,x));
  const num = x => Number(x.toPrecision(10));
  function locate(e, b, start) {
    const m = root.getScreenCTM();
    if (!m) throw Error('无法定位画布。');
    const pt = new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());
    if (![pt.x,pt.y].every(Number.isFinite)) throw Error('无法定位画布。');
    if (start) {
      const r = root.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom ||
          pt.x < b.x || pt.y < b.y || pt.x > b.x+b.w || pt.y > b.y+b.h) return null;
    }
    return {x:clamp(pt.x,b.x,b.x+b.w), y:clamp(pt.y,b.y,b.y+b.h), m};
  }
  function arrow(a,b,u) {
    const dx=b.x-a.x, dy=b.y-a.y, len=Math.hypot(dx,dy);
    if (!len) return 'M'+num(a.x)+' '+num(a.y);
    const ex=dx/len, ey=dy/len, nx=-ey, ny=ex, shaft=Math.min(u*.008,len*.09),
      head=Math.min(u*.028,len*.27), neck=len-Math.min(u*.061,len*.38);
    return [[0,shaft],[neck,shaft],[neck,head],[len,0],[neck,-head],[neck,-shaft],[0,-shaft]]
      .map(([x,y],i)=>(i?'L':'M')+num(a.x+x*ex+y*nx)+' '+num(a.y+x*ey+y*ny)).join('')+'Z';
  }
  function geometry(n, key, a, b, box, centered=false) {
    const u=Math.min(box.w,box.h), w=Math.abs(b.x-a.x), h=Math.abs(b.y-a.y);
    if (key === 'rect') put(n,{x:num(Math.min(a.x,b.x)), y:num(Math.min(a.y,b.y)), width:num(w), height:num(h)});
    else if (key === 'ellipse') put(n,{cx:num((a.x+b.x)/2), cy:num((a.y+b.y)/2), rx:num(w/2), ry:num(h/2)});
    else if (key === 'arrow') n.setAttribute('d',arrow(a,b,u));
    else {
      const size=u*.055;
      put(n,{x:num(centered?a.x:clamp(a.x,box.x,box.x+box.w-size)),
        y:num(clamp(a.y+(centered?size*.33:0),box.y+size,box.y+box.h)), 'font-size':num(size),
        'font-family':'sans-serif', 'text-anchor':centered?'middle':'start'});
    }
  }
  function makeNode(key,a,b,box,centered=false) {
    const n=svg(key === 'arrow'?'path':key), u=Math.min(box.w,box.h);
    if (key === 'rect' || key === 'ellipse')
      put(n,{fill:key==='rect'?'#cde8df':'#e0def3',stroke:key==='rect'?'#377661':'#71639e','stroke-width':num(u*.004)});
    else put(n,{fill:key==='arrow'?'#246851':'#183e32',stroke:'none'});
    geometry(n,key,a,b,box,centered); return n;
  }
  function commit(n,key) {
    if (root.getElementsByTagName('*').length+1 >= globalThis.sketchNodeLimit) throw Error('画布已达到元素上限，无法再添加。');
    let serial=1;
    while (document.getElementById(names[key]+serial)) serial++;
    n.id=names[key]+serial;
    const before=current();
    if (before.length+xml.serializeToString(n).length+8 > svgLimit) throw Error('添加后会超过 SVG 大小上限。');
    root.append(n); snap(before); select(n); setTool('select');
    notify('已添加'+n.id+'。可拖动、改属性或撤销。');
  }
  function centerAdd() {
    if (tool === 'select') return;
    try {
      const b=bounds(), cx=b.x+b.w/2, cy=b.y+b.h/2, half=Math.min(b.w*.16,b.h*.26);
      if (tool === 'text') {startText({x:cx,y:cy},true);return;}
      const hy=tool==='arrow'?0:Math.min(b.h*.12,half*.65);
      const n=makeNode(tool,{x:cx-half,y:cy-hy},{x:cx+half,y:cy+hy},b);
      commit(n,tool); buttons.get('select').focus();
    } catch(ex) {notify(ex.message);}
  }
  center.addEventListener('click',centerAdd);
  function preview(d,p) {
    if (d.key === 'text') return;
    if (!d.overlay) {
      d.overlay=put(svg('svg'), {class:'sketch-draw-preview','aria-hidden':'true',focusable:'false'});
      d.group=svg('g'); d.node=makeNode(d.key,d.a,p,d.b);
      put(d.group,{opacity:'.66'}); d.group.append(d.node); d.overlay.append(d.group); document.body.append(d.overlay);
    }
    const m=p.m;
    d.group.setAttribute('transform','matrix('+[m.a,m.b,m.c,m.d,m.e,m.f].join(' ')+')');
    geometry(d.node,d.key,d.a,p,d.b);
  }
  function enough(d,p) {
    const dx=p.x-d.a.x, dy=p.y-d.a.y, m=p.m;
    if (d.key==='arrow') return Math.hypot(m.a*dx+m.c*dy,m.b*dx+m.d*dy) >= 4;
    return Math.abs(dx)*Math.hypot(m.a,m.b)>=2 && Math.abs(dy)*Math.hypot(m.c,m.d)>=2;
  }
  const intercept = e => {if(e.cancelable)e.preventDefault(); e.stopImmediatePropagation();};
  stage.addEventListener('pointerdown', e => {
    if (tool === 'select') return;
    if (e.button !== 0 || e.isPrimary === false) {e.stopImmediatePropagation();return;}
    intercept(e);
    if (active) return;
    try {
      const b=bounds(), a=locate(e,b,true);
      if (!a) {notify('请从画布内开始绘制。');return;}
      active={id:e.pointerId, key:tool, doc:root, a, b, sx:e.clientX, sy:e.clientY};
      try {stage.setPointerCapture(e.pointerId);} catch { /* Synthetic events need no capture. */ }
    } catch(ex) {stopDrag();notify(ex.message);}
  },true);
  stage.addEventListener('pointermove',e=>{
    const d=active;if (!d || d.id!==e.pointerId) return;
    intercept(e); if(root!==d.doc){stopDrag();return;}
    try {const p=locate(e,d.b,false); if(d.overlay || enough(d,p)) preview(d,p);}
    catch(ex){stopDrag();notify(ex.message);}
  },true);
  stage.addEventListener('pointerup',e=>{
    const d=active;if (!d || d.id!==e.pointerId) return;
    intercept(e); stopDrag(); if(root!==d.doc)return;
    try {
      const p=locate(e,d.b,false);
      if (d.key==='text') {
        if(Math.hypot(e.clientX-d.sx,e.clientY-d.sy)>6){notify('添加文字只需点一下，无需拖动。');return;}
        startText(d.a,false);return;
      }
      if (!enough(d,p)) {notify('拖动范围太小，未添加'+names[d.key]+'。');return;}
      commit(makeNode(d.key,d.a,p,d.b),d.key);
    } catch(ex){notify(ex.message);}
  },true);
  const interrupt=e=>{
    if(active?.id!==e.pointerId)return;
    intercept(e);stopDrag();notify('已取消此次绘制。');
  };
  stage.addEventListener('pointercancel',interrupt,true);
  stage.addEventListener('lostpointercapture',interrupt,true);
  window.addEventListener('blur',stopDrag);
  window.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||tool==='select'||document.querySelector('dialog[open]'))return;
    intercept(e);reset();notify('已回到选择工具。');
  },true);
  setTool('select');
})();
