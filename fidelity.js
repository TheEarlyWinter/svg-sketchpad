// The sanitizer supplies names, never executable SVG, CSS values, or source URLs.
// Reporting is independent of the active selection, undo stack and import preview.
(() => {
  'use strict';
  const make = (tag, cls, value) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (value !== undefined) node.textContent = value;
    return node;
  };
  const withId = (tag, id, value) => {
    const node = make(tag, '', value);
    node.id = id;
    return node;
  };
  const nav = document.querySelector('header > nav');
  let badge = nav && Array.from(nav.children).find(el => el.tagName === 'BUTTON' && el.id === 'fidelity');
  if (!badge) {
    badge = withId('button', 'fidelity', '导入检查');
    (nav || document.body).append(badge);
  }
  badge.type = 'button';
  badge.setAttribute('aria-haspopup', 'dialog');
  badge.setAttribute('aria-controls', 'fidelity-dialog');

  const dialog = withId('dialog', 'fidelity-dialog');
  dialog.setAttribute('aria-labelledby', 'fidelity-title');
  dialog.setAttribute('aria-describedby', 'fidelity-summary');
  const top = make('div', 'fidelity-head');
  const eyebrow = make('div', 'fidelity-eyebrow', 'SVG 导入检查');
  const title = withId('h2', 'fidelity-title');
  const summary = withId('p', 'fidelity-summary');
  top.append(eyebrow, title, summary);
  const list = withId('ul', 'fidelity-list');
  const overflow = withId('p', 'fidelity-more');
  const note = withId('p', 'fidelity-note');
  const footer = make('footer');
  const cancelButton = withId('button', 'fidelity-cancel');
  cancelButton.type = 'button';
  cancelButton.autofocus = true;
  const proceedButton = withId('button', 'fidelity-proceed', '使用静态副本');
  proceedButton.type = 'button';
  proceedButton.className = 'primary';
  footer.append(cancelButton, proceedButton);
  dialog.append(top, list, overflow, note, footer);
  document.body.append(dialog);

  const groups = {
    sheet: ['样式表', '由样式表设置的颜色、字体或位置可能变成默认值。'],
    motion: ['动画和交互', '画板只保留静态图形，不会播放这些动画或执行交互。'],
    reference: ['图片或引用', '不能读取的图片、图形或效果可能缺失；画板不会联网补齐。'],
    effect: ['滤镜与图形效果', '阴影、模糊、裁剪或其他效果可能改变或消失。'],
    type: ['文字排版', '字形、间距或沿路径排列的文字可能与原图不同。'],
    css: ['局部样式', '这些样式不会生效，相关对象将使用剩余样式或默认外观。'],
    object: ['不支持的图形或容器', '这些对象不会显示；若移除的是容器，其内容也可能缺失。'],
    attr: ['其他属性', '这些设置不会保留，相关对象的外观或行为可能不同。'],
    check: ['需要核对', '这类内容可能与原文件中的显示方式不同。']
  };
  function groupFor(i) {
    const name = i.name.toLowerCase(), el = i.element.toLowerCase(), kind = i.kind;
    if (/^(xml-stylesheet|stylesheet|@import)$/.test(name) || (kind === 'element' && name === 'style')) return 'sheet';
    if ((kind === 'element' && /^(animate|set$|discard$|script$|mpath$|handler$|listener$)/.test(name))
      || (kind === 'attribute' && /^on/.test(name)) || /^(animation|transition)(-|$)/.test(name)) return 'motion';
    if (/^(href|xlink:href|src|srcset|external|external-reference|external-url|external-resource|missing-reference|base|xml:base)$/.test(name)
      || (kind === 'element' && /^(a|image|foreignobject|iframe|video|audio)$/.test(name) && name !== 'foreignobject')) return 'reference';
    if (/^(filter|fe[a-z]+|clip-path|clippath|mask|mask-type|mix-blend-mode|isolation|backdrop-filter|marker(-start|-mid|-end)?)$/.test(name)) return 'effect';
    if (/^(textpath|font|font-face|font-|kerning|letter-spacing|word-spacing|text-|white-space|writing-mode|baseline-shift|alignment-baseline|dominant-baseline)/.test(name)) return 'type';
    if (kind === 'style') return 'css';
    if (kind === 'element') return 'object';
    if (kind === 'attribute') return 'attr';
    if (el === 'image' && /reference|link|url/.test(name)) return 'reference';
    return 'check';
  }
  // Long or hostile names are labels only; never interpolate them into HTML, CSS or selectors.
  const cleanLabel = (s, max) => String(s == null ? '' : s).replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, max);
  const pack = (issues, total) => {
    const input = Array.isArray(issues) ? issues : [], n = Number(total);
    const metadata = input.some(i => i?.kind === 'info' && i?.name === 'metadata');
    const losses = input.filter(i => i?.kind !== 'info');
    const list = losses.slice(0, 80).map(i => ({
      kind: cleanLabel(i?.kind, 18), name: cleanLabel(i?.name, 70),
      element: cleanLabel(i?.element, 55), id: cleanLabel(i?.id, 60)
    }));
    return {list, metadata, count: Math.max(losses.length, Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0)};
  };
  let active = pack([], 0), pending = null;

  function updateBadge() {
    badge.textContent = active.count ? '导入检查 · ' + active.count : '导入检查';
    badge.classList.toggle('fidelity-flag', active.count > 0);
    badge.title = active.count ? '查看本图导入时发现的 ' + active.count + ' 处兼容性提示' : '查看当前画布的导入检查';
  }
  function render(report, reviewing) {
    const {list: items, count} = report;
    title.textContent = reviewing ? '有些内容不能原样导入' : (count ? '这张图导入时改了什么？' : (report.metadata ? '没有发现影响画面的兼容问题' : '未发现被移除的内容'));
    summary.textContent = reviewing
      ? '发现 ' + count + ' 处兼容性提示。当前画布还没变；你可以返回，或用适合离线编辑的静态副本继续。'
      : count ? '这是本次导入留下的 ' + count + ' 处兼容性提示，不是你后续的编辑记录。原文件没有被改写。'
      : '当前记录中没有兼容性提示。这不等于所有软件或字体下都能逐像素一致。';
    const buckets = new Map();
    for (const item of items) {
      const key = groupFor(item);
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(item);
    }
    const frag = document.createDocumentFragment();
    for (const [key, entries] of buckets) {
      const [name, effect] = groups[key];
      const li = make('li', 'fidelity-group');
      li.dataset.category = key;
      const heading = make('div', 'fidelity-line');
      heading.append(make('strong', '', name), make('span', 'fidelity-n', entries.length + ' 处'));
      const details = make('details');
      details.append(make('summary', '', entries.length === 1 ? '查看位置' : '查看这 ' + entries.length + ' 处的位置'));
      const positions = make('ul', 'fidelity-positions');
      for (const item of entries) {
        const row = make('li');
        const loc = item.id ? '图层 ' + item.id : (item.element ? '元素 ' + item.element : '');
        row.append(make('code', '', item.name || '未命名'));
        if (loc && !(item.kind === 'element' && !item.id && item.name === item.element))
          row.append(document.createTextNode(' · ' + loc));
        positions.append(row);
      }
      details.append(positions);
      li.append(heading, make('p', '', effect), details);
      frag.append(li);
    }
    if (report.metadata) {
      const li = make('li', 'fidelity-group fidelity-info');
      li.dataset.category = 'metadata'; li.dataset.level = 'info';
      li.style.backgroundColor = '#edf5fb'; li.style.borderColor = '#ccdeeb';
      li.append(make('strong', '', '元数据（可安全丢弃）'),
        make('p', '', '作者、日期等文件说明不进入编辑副本；不影响图形显示，未计入兼容问题。'));
      frag.append(li);
    }
    list.replaceChildren(frag);
    list.hidden = !items.length && !report.metadata;
    const skipped = Math.max(0, count - items.length);
    overflow.hidden = !skipped;
    overflow.textContent = skipped ? '为保持列表简短，只列出前 ' + items.length + ' 处；另有 ' + skipped + ' 处未展开。' : '';
    note.textContent = count
      ? '要保留原貌，可先在原软件中把样式改为元素属性、嵌入图片，或把特殊文字转为路径。若文字要继续编辑，请保留一份未转路径的原稿。'
      : '中文字体取决于本机安装的字库；导出 PNG 时，未绘制背景的区域保留透明度。';
    proceedButton.hidden = !reviewing;
    cancelButton.textContent = reviewing ? '返回，不导入' : '关闭';
  }
  function show() {
    if (!dialog.open) dialog.showModal();
    cancelButton.focus();
  }
  function finish(go) {
    const job = pending;
    pending = null;
    if (dialog.open) dialog.close();
    if (job) {
      const cb = go ? job.onProceed : job.onCancel;
      if (typeof cb === 'function') cb();
    }
  }
  cancelButton.addEventListener('click', () => finish(false));
  proceedButton.addEventListener('click', () => finish(true));
  dialog.addEventListener('cancel', e => {e.preventDefault(); finish(false);});
  dialog.addEventListener('close', () => {if (!dialog.open && pending) finish(false);});
  badge.addEventListener('click', () => {if (!pending) {render(active, false); show();}});
  globalThis.sketchFidelityReport = (issues, total) => {
    active = pack(issues, total);
    updateBadge();
    if (dialog.open && !pending) render(active, false);
  };
  globalThis.sketchFidelityConfirm = (issues, total, callbacks = {}) => {
    if (pending) {
      // A newer import must never silently authorize an older one.
      const old = pending;
      pending = null;
      if (typeof old.onCancel === 'function') old.onCancel();
    }
    const candidate = pack(issues, total);
    if (!candidate.count) {if (typeof callbacks.onProceed === 'function') callbacks.onProceed(); return;}
    pending = callbacks;
    render(candidate, true);
    show();
  };
  updateBadge();
})();
