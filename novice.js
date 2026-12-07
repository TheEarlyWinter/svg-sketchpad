let beginnerSync = () => {};
function initBeginner() {
  const host = $('beginnerTools'); if (!host || host.dataset.ready) return;
  host.dataset.ready = '1';
  host.innerHTML = '<details open><summary>第一次用？从这里开始</summary><ol><li>点「图稿模板」填内容出图，也可以自己新建画布或打开 SVG。</li><li>在画布上方选工具，拖出形状；用「选择」点图形。</li><li>按 Shift 点击或框选多个图形，再用对齐和等距。</li><li>点「连接」依次选起点和终点。改完可导出 SVG 或 PNG。</li></ol></details><fieldset><legend>给选中的图形换填充色</legend><div class="bg-colors"></div><small class="bg-hint"></small></fieldset>';
  const row = host.querySelector('.bg-colors'), hint = host.querySelector('.bg-hint');
  const palette = [['蓝','#2563eb'],['紫','#7c3aed'],['绿','#059669'],['橙','#ea580c'],['红','#dc2626'],['黑','#111827'],['白','#ffffff'],['无填充','none']];
  const allowed = new Set(['rect','circle','ellipse','path','polygon','polyline','text','tspan']);
  function target() {
    const n = selected;
    return n && root && root.contains(n) && !n.closest('defs,clipPath,mask,marker,pattern,symbol,filter') && allowed.has(n.localName) ? n : null;
  }
  for (const [label, color] of palette) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'bg-swatch';
    b.setAttribute('aria-label', color === 'none' ? '移除填充，保留描边' : '设为' + label + '色填充');
    const dot = document.createElement('i'); dot.setAttribute('aria-hidden','true');
    if (color === 'none') dot.className = 'bg-empty'; else dot.style.backgroundColor = color;
    b.append(dot, document.createTextNode(label)); row.append(b);
    b.addEventListener('click', () => {
      const n = target(); if (!n) { beginnerSync(); return; }
      const old = current();
      n.setAttribute('fill',color);
      if (n.style && n.style.getPropertyValue('fill')) n.style.setProperty('fill',color,n.style.getPropertyPriority('fill'));
      if (old !== current()) { snap(old); select(n); notify(color === 'none' ? '已移除填充，可撤销' : '已换成' + label + '色，可撤销'); }
      beginnerSync();
    });
  }
  beginnerSync = () => {
    const n = target(); row.querySelectorAll('button').forEach(b => b.disabled = !n);
    hint.textContent = n ? '只改填充，不改描边。' : selected?.localName === 'line' ? '直线没有可见的填充，请改“描边”。' : selected ? '请点选一个具体图形；这里不对整组上色。' : '先选一个图形，色块就能用了。';
  };
  beginnerSync();
}


