/* Offline template chooser. Only install() may put the finished art on the canvas. */
;(() => {
  'use strict';
  const trigger = document.getElementById('templates');
  if (!trigger || trigger.dataset.templatesReady) return;
  trigger.dataset.templatesReady = '1';
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-controls', 'templates-dialog');

  const dialog = document.createElement('dialog');
  dialog.id = 'templates-dialog';
  dialog.setAttribute('aria-labelledby', 'templates-heading');
  dialog.setAttribute('aria-describedby', 'templates-intro');
  // Static shell only. Neither field values nor the rendered SVG are inserted as HTML.
  dialog.innerHTML = `
    <form novalidate autocomplete="off">
      <div class="tp-scroll">
        <div class="tp-heading">
          <h2 id="templates-heading">用模板新建图表</h2>
          <p id="templates-intro">选一种版式，把示例换成你的内容。点「创建图表」前，当前画布不会改变。</p>
        </div>
        <fieldset class="tp-chooser">
          <legend><span class="tp-step" aria-hidden="true">1</span> 选择模板</legend>
          <div id="template-options"></div>
        </fieldset>
        <div class="tp-work">
          <section class="tp-editor" aria-labelledby="template-fields-heading">
            <div class="tp-section-title"><h3 id="template-fields-heading" tabindex="-1"><span class="tp-step" aria-hidden="true">2</span> 填写内容</h3>
              <button type="button" class="tp-jump" id="template-go-preview">查看预览 ↓</button></div>
            <div id="template-grow" class="tp-grow"><button type="button" id="template-grow-plus">+ 加一步</button><button type="button" id="template-grow-minus">移除最后一步</button><small id="template-grow-count" aria-live="polite"></small></div>
            <div id="template-fields"></div>
            <div id="template-empty-help" hidden><span id="template-empty-note"></span>
              <button type="button" id="template-defaults">用示例补齐空项</button></div>
          </section>
          <section class="tp-preview-panel" aria-labelledby="template-preview-heading">
            <div class="tp-section-title"><h3 id="template-preview-heading" tabindex="-1"><span class="tp-step" aria-hidden="true">3</span> 实时预览</h3>
              <button type="button" class="tp-jump" id="template-go-fields">返回填写 ↑</button></div>
            <figure><div class="tp-preview-mat"><img id="template-preview" alt="图表预览"></div>
              <figcaption>创建后，仍可在画布上修改文字、颜色和位置。</figcaption></figure>
          </section>
        </div>
      </div>
      <div class="tp-bottom">
        <div id="template-warning" hidden><label for="template-confirm"><input id="template-confirm" type="checkbox">
          <span>当前画布有改动。我确认用新图替换画布并清空撤销记录。<small>如需保留当前版本，请先取消并导出 SVG。</small></span></label></div>
        <p id="template-error" role="alert"></p>
        <footer><small>仅在本机生成，不改写原文件</small><div class="tp-actions">
          <button type="button" id="template-close">取消</button>
          <button type="submit" class="primary" id="template-create">创建图表</button>
        </div></footer>
      </div>
    </form>`;
  document.body.append(dialog);
  const el = id => dialog.querySelector('#' + id);
  const form = dialog.querySelector('form'), options = el('template-options'), fields = el('template-fields');
  const preview = el('template-preview'), error = el('template-error'), warning = el('template-warning');
  const consent = el('template-confirm'), create = el('template-create'), emptyHelp = el('template-empty-help');
  const ids = ['flow', 'compare'];
  const drafts = new Map(), radios = new Map(), controls = new Map(), counts = new Map();
  const size = id => counts.get(id) ?? (id==='flow'?3:2);
  const schema = spec => api.growFields(spec.id,size(spec.id));
  let api = null, currentSpec = null, objectURL = null, previewSVG = null, installing = false;

  function make(tag, classes) {
    const n = document.createElement(tag);
    if (classes) n.className = classes;
    return n;
  }
  function dirty() {
    try { return typeof globalThis.sketchHasUnsaved !== 'function' || Boolean(globalThis.sketchHasUnsaved()); }
    catch { return true; }
  }
  function updateButton() {
    create.disabled = installing || !previewSVG || (!warning.hidden && !consent.checked);
  }
  function checkDirty() {
    const wasHidden = warning.hidden;
    warning.hidden = !dirty();
    if (warning.hidden || wasHidden) consent.checked = false;
    updateButton();
  }
  function dropPreview() {
    const old = objectURL;
    objectURL = null; previewSVG = null;
    preview.removeAttribute('src');
    if (old) URL.revokeObjectURL(old);
  }
  function readDraft() {
    if (!currentSpec) return;
    const values = drafts.get(currentSpec.id);
    for (const [key, row] of controls) values[key] = row.input.value;
  }
  function previewNow() {
    if (!currentSpec) return;
    readDraft();
    const raw = drafts.get(currentSpec.id), values = Object.create(null);
    let blanks = 0;
    for (const f of schema(currentSpec)) {
      const v = raw[f.key].trim();
      if (!v) blanks++;
      values[f.key] = v || '…';  // A visible placeholder, never an implicit default in the finished file.
      controls.get(f.key).count.textContent = raw[f.key].length + ' / ' + f.maxLength;
    }
    emptyHelp.hidden = !blanks;
    if (blanks) el('template-empty-note').textContent = '有 ' + blanks + ' 项未填，预览以「…」标记。';
    try {
      const svg = api.render(currentSpec.id, values,size(currentSpec.id));
      if (typeof svg !== 'string' || !svg) throw Error();
      if (svg !== previewSVG || !objectURL) {
        const former = objectURL;
        objectURL = URL.createObjectURL(new Blob([svg], {type:'image/svg+xml;charset=utf-8'}));
        previewSVG = svg;
        preview.alt = currentSpec.label + '实时预览';
        preview.src = objectURL;
        if (former) URL.revokeObjectURL(former);
        const requested = objectURL;
        // Ignore decodes superseded by more typing, template switches or a closed dialog.
        preview.decode().catch(() => {
          if (requested !== objectURL || !dialog.open) return;
          dropPreview(); error.textContent = '未能显示预览。请重新选择模板，当前画布未改变。'; updateButton();
        });
      }
    } catch {
      dropPreview(); error.textContent = '未能生成预览。请重新选择模板，当前画布未改变。';
    }
    updateButton();
  }
  function addOption(spec) {
    const card = make('label', 'tp-card'), icon = make('span', 'tp-icon tp-icon-' + spec.id);
    icon.setAttribute('aria-hidden', 'true');
    for (let n = 0; n < 3; n++) icon.append(make('i'));
    const body = make('span', 'tp-card-copy'), title = make('strong'), desc = make('small');
    title.id = 'template-option-label-' + spec.id; title.textContent = spec.label;
    desc.id = 'template-option-desc-' + spec.id; desc.textContent = spec.description;
    body.append(title, desc);
    const radio = make('input');
    radio.type = 'radio'; radio.id = 'template-' + spec.id; radio.name = 'sketch-chart-template'; radio.value = spec.id;
    radio.setAttribute('aria-labelledby', title.id); radio.setAttribute('aria-describedby', desc.id);
    radio.addEventListener('change', () => { if (radio.checked) activate(spec); });
    card.htmlFor = radio.id; card.append(icon, body, radio); options.append(card); radios.set(spec.id, radio);
  }
  function activate(spec) {
    readDraft(); currentSpec = spec;
    if (!drafts.has(spec.id)) {
      const initial = Object.create(null);
      for (const f of spec.fields) initial[f.key] = String(f.value ?? '');
      drafts.set(spec.id, initial);
    }
    const values = drafts.get(spec.id), fragment = document.createDocumentFragment();
    const model=schema(spec),n=size(spec.id),isFlow=spec.id==='flow',limit=isFlow?8:6;
    const plus=el('template-grow-plus'),minus=el('template-grow-minus');
    plus.textContent=isFlow?'+ 加一步':'+ 加一组';minus.textContent=isFlow?'移除最后一步':'移除最后一组';
    plus.disabled=n>=limit;minus.disabled=n<=2;el('template-grow-count').textContent=n+' / '+limit+(isFlow?' 步':' 组');
    for(const f of model)if(!Object.hasOwn(values,f.key))values[f.key]=String(f.value??'');
    radios.get(spec.id).checked = true;
    for (const [id, r] of radios) r.parentElement.classList.toggle('tp-selected', id === spec.id);
    controls.clear(); error.textContent = '';
    model.forEach((f, i) => {
      const row = make('div', 'tp-field'), caption = make('div', 'tp-field-caption');
      const label = make('label'), count = make('small', 'tp-count'), input = make('input');
      input.type = 'text'; input.id = 'template-input-' + i;
      input.dataset.templateField = f.key; input.value = values[f.key]; input.maxLength = f.maxLength;
      input.required = true; input.autocomplete = 'off';
      label.htmlFor = input.id; label.textContent = f.label;
      count.id = input.id + '-count'; input.setAttribute('aria-description', '最多可输入 ' + f.maxLength + ' 个字符');
      count.setAttribute('aria-hidden', 'true');
      if (i === 0) row.classList.add('tp-field-wide');
      input.addEventListener('input', () => {
        input.removeAttribute('aria-invalid'); error.textContent = ''; previewNow();
      });
      caption.append(label, count); row.append(caption, input); fragment.append(row);
      controls.set(f.key, {input, count});
    });
    fields.replaceChildren(fragment); previewNow();
  }
  function safeName(spec, values) {
    const prefix = spec.id === 'flow' ? '流程图' : '对比图';
    const raw = values.title || values[spec.fields[0].key] || '';
    const cleaned = String(raw).replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069<>:"/\\|?*]/g, ' ')
      .replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '');
    const short = Array.from(cleaned).slice(0, 48).join('').replace(/[. ]+$/g, '');
    // Prefix also prevents Windows device names (CON, PRN, LPT1, etc.) becoming a basename.
    return prefix + (short && short !== prefix ? '-' + short : '') + '.svg';
  }
  function open() {
    if (dialog.open) return;
    api = globalThis.sketchTemplates;
    const specs = ids.map(id => api?.list?.find(s => s.id === id));
    if (typeof api?.render !== 'function' || specs.some(s => !s || !s.fields?.length)) {
      notify('图表模板未能载入，当前画布未改变。'); return;
    }
    drafts.clear(); counts.clear(); controls.clear(); radios.clear(); currentSpec = null; options.replaceChildren();
    for (const spec of specs) addOption(spec);
    consent.checked = false; error.textContent = ''; checkDirty();
    dialog.showModal(); activate(specs[0]);
    dialog.querySelector('.tp-scroll').scrollTop = 0; radios.get(specs[0].id).focus({preventScroll:true});
  }
  function close() { if (dialog.open) dialog.close(); }
  trigger.addEventListener('click', open);
  function grow(delta){
    if(!currentSpec)return;
    const spec=currentSpec,n=size(spec.id),limit=spec.id==='flow'?8:6, next=n+delta;
    if(next<2||next>limit)return;
    readDraft();counts.set(spec.id,next);activate(spec);
    if(delta>0){const fields=schema(spec);controls.get(fields[fields.length-2].key)?.input.focus();}
  }
  el('template-grow-plus').onclick=()=>grow(1);
  el('template-grow-minus').onclick=()=>grow(-1);
  el('template-close').addEventListener('click', close);
  consent.addEventListener('change', () => { checkDirty(); updateButton(); });
  el('template-defaults').addEventListener('click', () => {
    if (!currentSpec) return;
    let first;
    for (const f of schema(currentSpec)) {
      const input = controls.get(f.key).input;
      if (!input.value.trim()) { input.value = String(f.value ?? ''); input.removeAttribute('aria-invalid'); first ||= input; }
    }
    error.textContent = ''; previewNow(); first?.focus();
  });
  el('template-go-preview').addEventListener('click', () => el('template-preview-heading').focus());
  el('template-go-fields').addEventListener('click', () => controls.values().next().value?.input.focus());
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    dropPreview(); currentSpec = null; drafts.clear(); controls.clear(); radios.clear();
    fields.replaceChildren(); options.replaceChildren(); preview.alt = '图表预览';
    trigger.focus({preventScroll:true});
  });
  form.addEventListener('submit', e => {
    e.preventDefault(); if (!dialog.open || installing || !currentSpec) return;
    error.textContent = ''; readDraft();
    const spec = currentSpec, raw = drafts.get(spec.id), values = Object.create(null);
    for (const f of schema(spec)) {
      const input = controls.get(f.key).input, v = raw[f.key].trim();
      if (!v || raw[f.key].length > f.maxLength) {
        input.setAttribute('aria-invalid', 'true');
        error.textContent = !v ? '请填写「' + f.label + '」，或用示例补齐空项。' : '「' + f.label + '」最多可填 ' + f.maxLength + ' 个字符。';
        input.focus(); return;
      }
      values[f.key] = v;
    }
    // Re-check rather than relying on the snapshot at modal-open time.
    checkDirty();
    if (!warning.hidden && !consent.checked) { consent.focus(); return; }
    if (!previewSVG) { previewNow(); if (!previewSVG) return; }
    installing = true; updateButton();
    try {
      const svg = api.render(spec.id, values,size(spec.id));
      install(svg, safeName(spec, values), false);
    } catch {
      installing = false; updateButton(); error.textContent = '未能创建图表，请检查输入后重试。'; return;
    }
    installing = false;
    // The editor switched identity via install. The new work now earns its own local draft.
    try { globalThis.sketchDraftChanged?.(); } catch {
      close(); notify('已创建图表，但未能保存本机草稿，请导出 SVG 保留副本。'); return;
    }
    close(); notify('已创建' + spec.label + '。点选文字或图形可继续编辑。');
  });
})();
