/* Device-only recovery. Never writes an imported file, never restores without a click. */
;(() => {
  'use strict';
  const trigger = document.getElementById('drafts');
  if (!(trigger instanceof HTMLButtonElement) || trigger.dataset.draftsReady) return;
  trigger.dataset.draftsReady = '1';

  const PREFIX = 'svg-sketchpad:local-draft:v1:', MAX = 4, DELAY = 650;
  const MAX_SVG = 4 * 1024 * 1024;
  const idPattern = /^[a-z0-9-]{8,80}$/i;
  function newId() {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + '-' + Math.random().toString(36).slice(2);
  }
  const owned = key => typeof key === 'string' && key.startsWith(PREFIX) && idPattern.test(key.slice(PREFIX.length));
  const wrap = document.createElement('span'), indicator = document.createElement('small');
  wrap.className = 'drafts-tools'; indicator.id = 'drafts-indicator';
  indicator.setAttribute('role', 'status');
  trigger.before(wrap); wrap.append(trigger, indicator);
  trigger.setAttribute('aria-haspopup', 'dialog'); trigger.setAttribute('aria-controls', 'drafts-dialog');

  const d = document.createElement('dialog');
  d.id = 'drafts-dialog'; d.setAttribute('aria-labelledby', 'drafts-heading');
  // Only static interface markup here. File names, errors and SVG data never enter HTML.
  d.innerHTML = `
    <h2 id="drafts-heading">本机草稿</h2>
    <p class="drafts-intro">编辑后自动保留最近 4 张画布，每张只留最近一次修改。恢复只替换画布，不会改写原 SVG。</p>
    <p class="drafts-note">草稿只存在当前浏览器或应用中，不会上传。清理数据或关闭无痕窗口可能使草稿丢失，重要版本请导出 SVG。</p>
    <p id="drafts-message" role="status"></p>
    <ul id="drafts-list" aria-label="可恢复的本机草稿"></ul>
    <section id="drafts-confirmation" aria-labelledby="drafts-action-title" hidden>
      <h3 id="drafts-action-title"></h3><p id="drafts-action-note"></p>
      <div class="drafts-actions"><button type="button" id="drafts-cancel">返回列表</button><button type="button" id="drafts-confirm" class="primary"></button></div>
    </section>
    <footer><button type="button" id="drafts-retry" hidden>重试保存</button><button type="button" id="drafts-close" autofocus>关闭</button></footer>`;
  document.body.append(d);
  const get = id => d.querySelector('#' + id);
  const list = get('drafts-list'), msg = get('drafts-message'), panel = get('drafts-confirmation');
  const close = get('drafts-close'), cancel = get('drafts-cancel'), confirm = get('drafts-confirm'), retry = get('drafts-retry');
  let active = {id: newId(), rev: null}, timer = 0, pending = null, restoring = null, question = null;
  let rows = [], readError = '', writeError = '', notice = '', priorFailure = false;
  const when = new Intl.DateTimeFormat('zh-CN', {year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:false});

  function problem(e, write) {
    if (/quota/i.test(e?.name || '') || e?.code === 22 || e?.code === 1014)
      return '本机存储空间不足，本次草稿未保存。请导出 SVG，或丢弃不需要的草稿后重试。';
    return write ? '无法写入本机存储，本次草稿未保存。请导出 SVG，并检查浏览器的存储权限。'
                 : '无法读取本机草稿。请检查浏览器的本机存储权限；要保留当前画布，请导出 SVG。';
  }
  function readOne(store, id) {
    const raw = store.getItem(PREFIX + id);
    if (raw === null) return null;
    try {
      const r = JSON.parse(raw);
      if (r?.v !== 1 || r.id !== id || !idPattern.test(r.rev) ||
          !Number.isSafeInteger(r.updated) || r.updated < 1 || r.updated > 8640000000000000 ||
          typeof r.name !== 'string' || !r.name.length || r.name.length > 512 ||
          typeof r.svg !== 'string' || !r.svg.length || r.svg.length > MAX_SVG) throw Error();
      return r;
    } catch {
      // Keep damaged data visible and explicitly removable. Never attempt to install it.
      return {id, name:'无法读取的草稿', rev:null, updated:0, broken:true};
    }
  }
  function scan(store) {
    const found = [];
    for (let i = 0, n = store.length; i < n; i++) {
      const key = store.key(i);
      if (!owned(key)) continue;
      const r = readOne(store, key.slice(PREFIX.length));
      if (r) found.push({id:r.id, name:r.name, rev:r.rev, updated:r.updated, broken:!!r.broken});
    }
    return found.sort((a,b) => b.updated - a.updated || a.id.localeCompare(b.id));
  }
  function paintStatus() {
    const err = writeError || readError;
    const n = rows.length, saved = rows.find(r => r.id === active.id);
    let short, long, level = 'ok';
    if (err) {
      level = 'error'; short = writeError ? '草稿未保存' : '存储不可用'; long = err;
    } else if (pending) {
      level = 'pending'; short = '等待自动保存'; long = '本次画布修改等待写入本机草稿。';
    } else if (priorFailure) {
      level = 'error'; short = '上一画布未存'; long = '上一张画布的修改未能写入本机草稿。';
    } else if (saved && !saved.broken) {
      short = '已存本机'; long = '当前画布的本机草稿：' + when.format(saved.updated) + '。重要版本仍请导出 SVG。';
    } else {
      short = n ? n + ' 份可查看' : '编辑后自动存'; long = n ? '有 ' + n + ' 份本机草稿，可点开查看或恢复。' : '第一次编辑后，会在本机自动保存草稿。';
    }
    indicator.dataset.state = level; indicator.textContent = short; indicator.title = long; trigger.title = long;
    msg.dataset.state = err || priorFailure ? 'error' : '';
    msg.textContent = err || (priorFailure ? '上一张画布的修改未能写入草稿。' : '') || notice || (n ? '按最后修改时间排列，最新的在前。' : '还没有本机草稿。修改画布后，会自动在这里留一份。');
    retry.hidden = !(writeError || readError) || !!question;
  }
  function paintList() {
    const fragment = document.createDocumentFragment();
    for (const r of rows) {
      const row = document.createElement('li'), label = document.createElement('div'), name = document.createElement('strong');
      row.className = 'draft-row'; row.dataset.draftId = r.id; label.className = 'drafts-label';
      name.textContent = r.name; name.dir = 'auto';
      const time = document.createElement('small');
      time.textContent = r.broken ? '记录损坏，不能恢复' : when.format(r.updated) + (r.id === active.id ? ' · 当前画布' : '');
      label.append(name, time);
      const actions = document.createElement('div'); actions.className = 'drafts-actions';
      const restore = document.createElement('button'), discard = document.createElement('button');
      restore.type = discard.type = 'button'; restore.className = 'draft-restore'; discard.className = 'draft-discard';
      restore.textContent = '恢复'; discard.textContent = '丢弃'; restore.disabled = !!r.broken;
      restore.setAttribute('aria-label', '恢复 ' + r.name); discard.setAttribute('aria-label', '丢弃 ' + r.name);
      restore.addEventListener('click', () => {
        let dirty = true;
        try { if (typeof globalThis.sketchHasUnsaved === 'function') dirty = Boolean(globalThis.sketchHasUnsaved()); } catch {}
        if (dirty) ask('restore', r); else act('restore', r);
      });
      discard.addEventListener('click', () => ask('discard', r));
      actions.append(restore, discard); row.append(label, actions); fragment.append(row);
    }
    list.replaceChildren(fragment);
  }
  function refreshRows() {
    try { rows = scan(window.localStorage); readError = ''; }
    catch (e) { rows = []; readError = problem(e, false); }
    if (d.open) paintList();
    paintStatus();
  }
  function writePending() {
    window.clearTimeout(timer); timer = 0;
    if (!pending) return true;
    let store, wrote = false;
    try {
      if (pending.svg.length > MAX_SVG) {
        writeError = '画布超过了草稿可恢复的容量，本次未自动保存。请直接导出 SVG。'; paintStatus(); return false;
      }
      store = window.localStorage;
      const old = readOne(store, active.id);
      if ((old?.rev || null) !== active.rev || old?.broken) {
        // Another window edited/deleted this checkpoint; do not overwrite its version.
        active = {id:newId(), rev:null};
      }
      const r = {v:1, id:active.id, rev:newId(), name:pending.name, updated:Date.now(), svg:pending.svg};
      const body = JSON.stringify(r);
      // setItem is atomic; do not remove the last good draft to make room for a write that might fail.
      store.setItem(PREFIX + r.id, body);
      wrote = true; active.rev = r.rev; pending = null; writeError = ''; priorFailure = false;
      const all = scan(store), keep = new Set([active.id]);
      if (restoring) keep.add(restoring.id);
      for (const item of all) if (keep.size < MAX) keep.add(item.id);
      for (const item of all) if (!keep.has(item.id)) store.removeItem(PREFIX + item.id);
    } catch (e) {
      if (!wrote) writeError = problem(e, true);
      else notice = '当前草稿已保存，但整理旧草稿失败。';
    }
    refreshRows();
    return wrote;
  }
  function changed(serialized) {
    if (!root) return;
    try {
      // Capture at the transaction boundary, not later during a partially completed drag.
      const svg = typeof serialized === 'string' ? serialized : current();
      pending = {name:String(base || '未命名画布.svg').slice(0, 512), svg};
      notice = ''; window.clearTimeout(timer); timer = window.setTimeout(writePending, DELAY); paintStatus();
    } catch {
      writeError = '无法生成本次草稿。请先导出 SVG。'; paintStatus();
    }
  }
  function opened() {
    // The editor calls beforeSwitch while the *old* canvas is still active.
    window.clearTimeout(timer); timer = 0;
    if (pending) priorFailure = true;
    pending = null; writeError = ''; notice = '';
    active = restoring ? {id:restoring.id, rev:restoring.rev} : {id:newId(), rev:null};
    paintStatus();
  }
  function resetQuestion(focus) {
    const old = question; question = null; panel.hidden = true; list.hidden = false; close.hidden = false; paintStatus();
    if (focus && old) {
      const row = [...list.children].find(el => el.dataset.draftId === old.r.id);
      (row?.querySelector(old.kind === 'discard' ? '.draft-discard' : '.draft-restore') || close).focus();
    }
  }
  function ask(kind, r) {
    question = {kind, r}; list.hidden = true; close.hidden = true; panel.hidden = false; retry.hidden = true;
    get('drafts-action-title').textContent = kind === 'discard' ? '丢弃这份本机草稿？' : '用草稿替换已修改的画布？';
    get('drafts-action-note').textContent = kind === 'discard'
      ? '“' + r.name + '”的本机草稿将被删除。当前画布和原文件不会改变。'
      : '将恢复“' + r.name + '”并清空当前撤销记录。要永久保留当前版本，请先返回并导出 SVG。';
    confirm.textContent = kind === 'discard' ? '确认丢弃' : '确认恢复'; cancel.focus();
  }
  function act(kind, shown) {
    const id = shown.id;
    try {
      const store = window.localStorage, r = readOne(store, id);
      if (!r || r.rev !== shown.rev) {
        notice = '这份草稿刚被更新或删除，请重新选择。'; resetQuestion(false); refreshRows(); close.focus(); return;
      }
      if (kind === 'discard') {
        store.removeItem(PREFIX + id);
        if (id === active.id) {
          window.clearTimeout(timer); timer = 0; pending = null; writeError = ''; active = {id:newId(), rev:null};
        }
        notice = '已丢弃这份本机草稿。当前画布和原文件未改变。';
        resetQuestion(false); refreshRows(); close.focus(); return;
      }
      if (r.broken) throw Error('草稿内容损坏，不能恢复。');
      restoring = r;
      // install invokes the same sanitizer, reset and render path as a normal SVG import.
      install(r.svg, r.name, false);
      active = {id:r.id, rev:r.rev};
      // Keep this exact document identity and its stored copy; never consume a draft on recovery.
      const safe = current();
      if (safe !== r.svg || store.getItem(PREFIX + r.id) === null) { changed(safe); writePending(); }
      resetQuestion(false); d.close(); refreshRows();
      notify('已恢复本机草稿“' + r.name + '”。原文件未改变。' + (writeError ? ' 新版本尚未存入草稿，请导出 SVG。' : ''));
    } catch (e) {
      notice = (kind === 'restore' ? '恢复失败：' : '丢弃失败：') + (e?.message || '本机存储不可用。');
      resetQuestion(false); refreshRows(); close.focus();
    } finally { restoring = null; }
  }
  trigger.addEventListener('click', () => {
    if (d.open) return;
    notice = ''; resetQuestion(false); writePending(); d.showModal(); refreshRows(); close.focus();
  });
  confirm.addEventListener('click', () => { if (question) act(question.kind, question.r); });
  cancel.addEventListener('click', () => resetQuestion(true));
  close.addEventListener('click', () => d.close());
  retry.addEventListener('click', () => { writePending(); refreshRows(); });
  d.addEventListener('cancel', e => { if (question) { e.preventDefault(); resetQuestion(true); } });
  d.addEventListener('close', () => resetQuestion(false));
  window.addEventListener('storage', e => { if (e.key === null || owned(e.key)) refreshRows(); });
  window.addEventListener('pagehide', writePending);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') writePending(); });
  globalThis.sketchDraftChanged = changed;
  globalThis.sketchDraftBeforeSwitch = writePending;
  globalThis.sketchDraftOpened = opened;
  refreshRows();
})();
