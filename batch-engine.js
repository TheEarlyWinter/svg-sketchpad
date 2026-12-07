/* Offline Agent v2. A draft addresses only the explicitly selected, eligible DOM
   nodes pinned in its ticket. Preview and apply never parse or insert SVG/HTML. */
;(() => {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const MAX_TARGETS = 60, MAX_RAW = 192 * 1024, MAX_TEXT = 2000;
  const shapes = new Set('rect circle ellipse path line polygon polyline text tspan'.split(' '));
  const containers = new Set('svg g a switch text tspan textPath'.split(' '));
  const labels = {rect:'矩形',circle:'圆',ellipse:'椭圆',path:'路径',line:'线条',
    polygon:'多边形',polyline:'折线',text:'文字',tspan:'文字片段'};
  const sessions = new WeakMap();
  const color = /^(?:none|#(?:[0-9a-f]{3}|[0-9a-f]{6}))$/i;
  const xmlInvalid = /[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u;
  const bad = message => { throw new Error(message); };
  const own = (obj,key) => Object.prototype.hasOwnProperty.call(obj,key);
  const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const exact = (o,fields) => record(o) && Object.keys(o).length === fields.length && fields.every(k=>own(o,k));
  let serial = 0;
  const nonce = () => 'b2-' + (++serial).toString(36) + '-' + (globalThis.crypto?.getRandomValues
    ? Array.from(globalThis.crypto.getRandomValues(new Uint32Array(3)),v=>v.toString(36)).join('-')
    : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));

  function trimValue(s,max) {
    if (s == null || s.length <= max) return s;
    const end = /[\ud800-\udbff]/.test(s[max-1]) ? max-1 : max;
    return s.slice(0,end) + '…（共 ' + s.length + ' 字符）';
  }
  function stateOf(getState) {
    const s = typeof getState === 'function' && getState();
    if (!s || s.root?.localName !== 'svg' || s.root.namespaceURI !== NS ||
        !Array.isArray(s.nodes) || typeof s.svg !== 'string')
      bad('画板或选区不可用，请重新打开批量修改单。');
    return {root:s.root,nodes:Array.from(new Set(s.nodes)),svg:s.svg};
  }
  function fieldsFor(n,root) {
    if (!n || n === root || n.nodeType !== 1 || n.namespaceURI !== NS || !root.contains(n) ||
        !shapes.has(n.localName) || n.childElementCount !== 0) return [];
    // Do not descend into definitions, markers, filters, foreignObject or other
    // non-drawing containers, even when their leaf has explicitly been supplied.
    for (let p=n.parentElement; p && p!==root; p=p.parentElement)
      if (p.namespaceURI !== NS || !containers.has(p.localName)) return [];
    if (n.localName === 'path' && (n.hasAttribute('data-sketch-connector') ||
        n.hasAttribute('data-sketch-from') || n.hasAttribute('data-sketch-to'))) return [];
    const f = n.localName === 'line' ? ['stroke','stroke-width'] : ['fill','stroke','stroke-width'];
    if (n.localName === 'text' || n.localName === 'tspan') {
      if (!Array.from(n.childNodes).every(c=>c.nodeType===3 || c.nodeType===4)) return [];
      f.unshift('text');
    }
    return f;
  }
  function location(n,root) {
    const pos = [];
    for (; n && n!==root; n=n.parentElement) {
      if (!n.parentElement) return '';
      pos.push(Array.prototype.indexOf.call(n.parentElement.children,n));
    }
    return pos.join('/');
  }
  const readValue = (n,k) => k === 'text' ? n.textContent :
    (n.style.getPropertyValue(k) || n.getAttribute(k));
  const compact = s => String(s || '').replace(/\s+/g,' ').trim();
  function nameOf(n) {
    const named=trimValue((compact(n.getAttribute('data-sketch-label'))||compact(n.getAttribute('data-sketch-label-default'))),64);
    if(named)return named;
    const id = compact(n.getAttribute('id'));
    if (id) return labels[n.localName] + ' #' + trimValue(id,64);
    if (n.localName === 'text' || n.localName === 'tspan') {
      const s = compact(n.textContent);
      if (s) return labels[n.localName] + '「' + trimValue(s,38) + '」';
    }
    return labels[n.localName];
  }
  // SVG inline styles can expose #abc as rgb(170, 187, 204). Do not offer
  // a diff which the CSSOM would simply serialize back to its starting value.
  function colorKey(v) {
    if (typeof v !== 'string') return v;
    const s = v.trim().toLowerCase();
    if (/^#[0-9a-f]{3}$/.test(s)) return '#' + [...s.slice(1)].map(x=>x+x).join('');
    const m = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/.exec(s);
    if (m && m.slice(1).every(x=>Number(x)<=255)) return '#' + m.slice(1).map(x=>Number(x).toString(16).padStart(2,'0')).join('');
    return s;
  }
  function sample(t,n) {
    if (t.allowed.includes('text')) {
      const old = n.textContent;
      return {text:old && old.length<120 ? old+'（示例）' : '示例文字 '+t.id};
    }
    const field = t.allowed.includes('fill') ? 'fill' : 'stroke';
    return {[field]:colorKey(readValue(n,field)) === '#397c66' ? '#b66744' : '#397c66'};
  }
  function create(getState) {
    const s=stateOf(getState), ticket=nonce(), targets=[], changes=[], internals=new Map();
    for (const n of s.nodes) {
      const allowed=fieldsFor(n,s.root);
      if (!allowed.length) continue; // Never silently expand a group into its children.
      if (targets.length===MAX_TARGETS) bad('每张修改单最多支持 60 个可修改对象，请缩小选区后重试。');
      const id='t'+(targets.length+1), label=nameOf(n), values={};
      for (const k of allowed) values[k]=trimValue(readValue(n,k),k==='text'?MAX_TEXT:160);
      const t=Object.freeze({id,label,tag:n.localName,allowed:Object.freeze(allowed),values:Object.freeze(values)});
      targets.push(t); internals.set(id,{n,t,path:location(n,s.root)});
      changes.push({target:id,set:sample(t,n)});
    }
    if (!targets.length) bad('选区没有可批量修改的对象。请选择具体图形或单段文字；分组、图片、引用、自动连接线与定义中的对象不会展开或修改。');
    const result=Object.freeze({ticket,selectedCount:s.nodes.length,skippedCount:s.nodes.length-targets.length,
      targets:Object.freeze(targets),example:{version:2,ticket,changes}});
    sessions.set(result,{getState,root:s.root,svg:s.svg,nodes:s.nodes,internals,seen:null,used:false});
    return result;
  }
  function fresh(session) {
    const m=sessions.get(session);
    if (!m || m.used) bad('这张批量修改单已失效或已使用，请重新打开并复制新单。');
    const now=stateOf(m.getState);
    if (now.root!==m.root || now.svg!==m.svg || now.nodes.length!==m.nodes.length ||
        now.nodes.some((n,i)=>n!==m.nodes[i]) ||
        [...m.internals.values()].some(({n,path})=>!m.root.contains(n) || location(n,m.root)!==path))
      bad('画板内容或选区已经变化，旧修改单不会应用。请重新选择对象并复制新单。');
    return m;
  }
  function parse(raw) {
    if (typeof raw!=='string' || !raw.trim()) bad('请粘贴 Agent 返回的 JSON，也可以先试用示例。');
    if (raw.length>MAX_RAW) bad('修改单太长，请减少目标或文字数量后再试。');
    let body=raw.trim();
    const fenced=/^\x60\x60\x60(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n\x60\x60\x60$/i.exec(body);
    if (fenced) body=fenced[1];
    let p;
    try {p=JSON.parse(body);} catch {bad('JSON 格式不对：只接受一个 JSON 对象或一个完整的 JSON 代码块，请去掉其他说明。');}
    // JSON.parse otherwise quietly keeps only the last duplicate key, making
    // a handoff ambiguous. Tokenize only strings/delimiters after syntax validation.
    const stack=[],tokens=/"(?:\\[\s\S]|[^"\\])*"|[{}\[\]]/g;
    let match;
    while ((match=tokens.exec(body))) {
      const token=match[0];
      if (token==='{') stack.push(new Set());
      else if (token==='[') stack.push(null);
      else if (token==='}' || token===']') stack.pop();
      else {
        const keys=stack[stack.length-1];
        if (!keys) continue;
        let at=tokens.lastIndex;
        while (at<body.length && /[ \t\n\r]/.test(body[at])) at++;
        if (body[at]!==':') continue;
        const k=JSON.parse(token);
        if (keys.has(k)) bad('JSON 对象含有重复字段：'+trimValue(k,45)+'。请每个字段只写一次。');
        keys.add(k);
      }
    }
    return p;
  }
  function proposed(k,v) {
    if (k==='text') {
      if (typeof v!=='string' || v.length>MAX_TEXT || xmlInvalid.test(v))
        bad('text 必须是最多 2000 个字符、可写入 SVG 的普通文字。');
      return v;
    }
    if (k==='stroke-width') {
      if (typeof v!=='number' || !Number.isFinite(v) || v<0 || v>1000)
        bad('stroke-width 必须是 0 到 1000 之间的 JSON 数字，不能带引号或单位。');
      return String(v);
    }
    if (typeof v!=='string' || v.length>7 || !color.test(v)) bad('fill 和 stroke 只支持 #RGB、#RRGGBB 或 none。');
    return v;
  }
  function inspect(session,m,raw) {
    const p=parse(raw);
    if (!exact(p,['version','ticket','changes']) || p.version!==2)
      bad('修改单格式不对：顶层只能有 version:2、ticket 和 changes。');
    if (p.ticket!==session.ticket) bad('ticket 不属于本次选区，请复制本次的批量修改单。');
    if (!Array.isArray(p.changes) || !p.changes.length || p.changes.length>MAX_TARGETS)
      bad('changes 必须是包含 1 至 60 个目标的数组。');
    const byId=new Map();
    for (const change of p.changes) {
      if (!exact(change,['target','set']) || typeof change.target!=='string')
        bad('changes 的每一项只能有 target 和 set。');
      const r=m.internals.get(change.target);
      if (!r) bad('修改单含有选区以外或未知的目标：'+trimValue(change.target,45)+'。');
      if (byId.has(change.target)) bad('目标 '+change.target+' 重复，请把同一对象的字段放在同一个 set 里。');
      if (!record(change.set) || !Object.keys(change.set).length) bad('每个目标的 set 至少需要一个允许修改的字段。');
      for (const k of Object.keys(change.set))
        if (!r.t.allowed.includes(k)) bad(r.t.id+' 不支持字段 '+trimValue(k,45)+'；允许：'+r.t.allowed.join('、')+'。');
      byId.set(change.target,change.set);
    }
    // Selection order and allowlist order make the diff/checkbox identities stable.
    const rows=[];
    for (const [id,{n,t}] of m.internals) {
      const set=byId.get(id); if (!set) continue;
      for (const k of t.allowed) {
        if (!own(set,k)) continue;
        const after=proposed(k,set[k]),before=readValue(n,k);
        if (before===after || (k!=='stroke-width' && k!=='text' && n.style.getPropertyValue(k) &&
              colorKey(before)===colorKey(after))) continue;
        rows.push({key:id+':'+k,target:id,label:t.label,field:k,before,after});
      }
    }
    if (!rows.length) bad('新值与当前值相同，没有需要应用的修改。');
    return rows;
  }
  function plan(session,raw) {
    const m=fresh(session); m.seen=null;
    const rows=inspect(session,m,raw); m.seen=raw;
    return rows;
  }
  function apply(session,raw,enabledKeys) {
    const m=fresh(session);
    if (typeof raw!=='string' || raw!==m.seen) bad('内容尚未预览或已经改变，请重新预览后再应用。');
    const rows=inspect(session,m,raw), all=new Set(rows.map(r=>r.key));
    if (!Array.isArray(enabledKeys) && !(enabledKeys instanceof Set)) bad('请勾选本次预览中的修改项。');
    const keys=Array.from(enabledKeys),selected=new Set(keys);
    if (!selected.size) bad('请至少勾选一项修改。');
    if (selected.size!==keys.length || keys.some(k=>!all.has(k))) bad('勾选项与本次预览不一致，请重新预览。');
    const work=rows.filter(r=>selected.has(r.key)),backups=new Map();
    for (const r of work) {
      const n=m.internals.get(r.target).n;
      if (!backups.has(n)) backups.set(n,{attrs:new Map(),children:null});
      const b=backups.get(n);
      if (r.field==='text') b.children=Array.from(n.childNodes);
      else {
        const attr=n.style.getPropertyValue(r.field)?'style':r.field;
        if (!b.attrs.has(attr)) b.attrs.set(attr,n.getAttribute(attr));
      }
    }
    try {
      for (const r of work) {
        const n=m.internals.get(r.target).n,k=r.field;
        if (k==='text') n.textContent=r.after; // literal, never innerHTML
        else if (n.style.getPropertyValue(k)) n.style.setProperty(k,r.after,n.style.getPropertyPriority(k));
        else n.setAttribute(k,r.after);
      }
    } catch {
      for (const [n,b] of backups) {
        for (const [a,v] of b.attrs) if (n.getAttribute(a)!==v) {
          if (v===null) n.removeAttribute(a); else n.setAttribute(a,v);
        }
        if (b.children && (n.childNodes.length!==b.children.length || b.children.some((c,i)=>n.childNodes[i]!==c))) {
          const fragment=n.ownerDocument.createDocumentFragment();
          for (const c of b.children) fragment.appendChild(c);
          n.replaceChildren(fragment);
        }
      }
      bad('写入失败，已还原本次修改；请重新预览。');
    }
    m.used=true; m.seen=null;
    return work.length;
  }
  globalThis.sketchBatchEngine=Object.freeze({create,plan,apply});
})();

