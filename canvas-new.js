/* Blank canvas chooser. This dialog and its guidance are never part of the SVG. */
;(() => {
  'use strict';
  const trigger = document.getElementById('new-canvas');
  if (!(trigger instanceof HTMLButtonElement) || trigger.dataset.canvasNewReady) return;
  trigger.dataset.canvasNewReady = '1';

  const sizes = new Map([
    ['standard', [800, 600]],
    ['wide', [1280, 720]],
    ['square', [1080, 1080]],
    ['portrait', [720, 1280]],
    ['single', [321, 241]], ['double', [673, 505]], ['toc', [312, 168]],
  ]);
  const limit = 4096;
  const d = document.createElement('dialog');
  d.id = 'new-canvas-dialog';
  d.setAttribute('aria-labelledby', 'canvas-new-heading');
  d.setAttribute('aria-describedby', 'canvas-new-intro');
  // This is static UI. Do not interpolate imported SVG, filenames or user input.
  d.innerHTML = `
    <form novalidate>
      <h2 id="canvas-new-heading">新建空白画布</h2>
      <p id="canvas-new-intro">先定尺寸，再添加图形或文字。画布背景透明，编辑时显示的白色不会被导出。</p>
      <label for="canvas-preset">常用尺寸</label>
      <select id="canvas-preset" autofocus>
        <option value="standard">标准横版 · 800 × 600</option>
        <option value="wide">宽屏 16:9 · 1280 × 720</option>
        <option value="square">正方形 · 1080 × 1080</option>
        <option value="portrait">竖版 9:16 · 720 × 1280</option>
        <option value="single">论文单栏 · 8.5 cm（约 241 pt），默认 4:3</option>
        <option value="double">论文双栏 · 17.8 cm（约 504 pt），默认 4:3</option>
        <option value="toc">TOC 图 · 8.25 × 4.45 cm</option>
        <option value="custom">自定义尺寸</option>
      </select>
      <div class="cn-dims">
        <div><label for="canvas-width">宽度（像素）</label><input id="canvas-width" type="number" inputmode="numeric" min="1" max="4096" step="1" value="800" required aria-describedby="canvas-size-hint"></div>
        <div><label for="canvas-height">高度（像素）</label><input id="canvas-height" type="number" inputmode="numeric" min="1" max="4096" step="1" value="600" required aria-describedby="canvas-size-hint"></div>
      </div>
      <p id="canvas-size-hint">宽、高可直接输入，各为 1 到 4096 之间的整数。</p>
      <div id="canvas-discard-warning" hidden>
        <p><strong>当前画布有改动。</strong>新建后不能用“撤销”找回。请确认已导出要保留的版本；还没导出的话，先点“取消”。</p>
        <label class="cn-consent"><input id="canvas-discard-confirm" type="checkbox">我确认结束当前画布，创建新画布</label>
      </div>
      <p id="canvas-new-error" role="alert"></p>
      <footer><button type="button" id="canvas-cancel">取消</button><button type="submit" class="primary" id="canvas-create">创建画布</button></footer>
    </form>`;
  document.body.append(d);
  const get = id => d.querySelector('#' + id);
  const form = d.querySelector('form'), presets = get('canvas-preset');
  const width = get('canvas-width'), height = get('canvas-height');
  const warning = get('canvas-discard-warning'), consent = get('canvas-discard-confirm');
  const create = get('canvas-create'), error = get('canvas-new-error');
  let creating = false;

  // If dirty-state tracking is unexpectedly unavailable, ask rather than discard silently.
  function dirty() {
    try { return typeof globalThis.sketchHasUnsaved !== 'function' || Boolean(globalThis.sketchHasUnsaved()); }
    catch { return true; }
  }
  function setWarning(on) {
    if (!on || warning.hidden) consent.checked = false;
    warning.hidden = !on;
    create.disabled = on && !consent.checked;
  }
  function clearError() {
    error.textContent = '';
    width.removeAttribute('aria-invalid'); height.removeAttribute('aria-invalid');
  }
  function dimension(input, label) {
    const n = input.valueAsNumber;
    if (/^\d+$/.test(input.value) && Number.isInteger(n) && n >= 1 && n <= limit) return n;
    error.textContent = '请输入 1 到 ' + limit + ' 之间的整数作为' + label + '。';
    input.setAttribute('aria-invalid', 'true'); input.focus();
    return null;
  }
  function custom() { clearError(); presets.value = 'custom'; }
  width.addEventListener('input', custom); height.addEventListener('input', custom);
  presets.addEventListener('change', () => {
    clearError();
    const size = sizes.get(presets.value);
    if (size) { width.value = String(size[0]); height.value = String(size[1]); }
    else { width.focus(); width.select(); }
  });
  consent.addEventListener('change', () => { setWarning(dirty()); clearError(); });
  trigger.addEventListener('click', () => {
    if (d.open) return;
    clearError(); consent.checked = false; setWarning(dirty());
    d.showModal(); presets.focus();
  });
  get('canvas-cancel').addEventListener('click', () => d.close());
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!d.open || creating) return;
    clearError();
    const w = dimension(width, '宽度'); if (w === null) return;
    const h = dimension(height, '高度'); if (h === null) return;
    // A file load might have finished while this dialog was open. Check again here.
    const needsConsent = dirty(); setWarning(needsConsent);
    if (needsConsent && !consent.checked) { consent.focus(); return; }
    creating = true;
    try {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('width', String(w)); svg.setAttribute('height', String(h));
      const paper={single:[8.5,6.375],double:[17.8,13.35],toc:[8.25,4.45]}[presets.value];
      if(paper){svg.setAttribute('width',paper[0]+'cm');svg.setAttribute('height',paper[1]+'cm');svg.setAttribute('viewBox','0 0 '+paper.map(cm=>+(cm*96/2.54).toFixed(6)).join(' '));}
      else svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      // XMLSerializer emits xmlns. No white rect or editor UI belongs in a blank drawing.
      install(new XMLSerializer().serializeToString(svg), '未命名画布.svg', false);
      d.close();
      notify('已新建 ' + w + ' × ' + h + ' 的透明画布。选“矩形”后在画布上按住拖动，就能画出第一个图形。');
    } catch {
      error.textContent = '创建画布失败，请检查尺寸后重试。';
    } finally { creating = false; }
  });
})();