'use strict';
(() => {
  /* =========================================================
   * 定数・ユーティリティ
   * ========================================================= */
  const STORAGE_KEY = 'memo-app-data';
  const DATA_VERSION = 1;
  const TRASH_TTL = 24 * 60 * 60 * 1000;
  const LONG_PRESS_MS = 450;
  const SLOP = 10;
  const DEFAULT_TITLE = { memo: '新しいメモ', list: '新しいリスト' };
  const TYPE_LABEL = { memo: 'メモ', list: 'リスト' };

  const ICON = {
    add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
    reorder: 'M3 15h18v-2H3v2zm0 4h18v-2H3v2zm0-8h18V9H3v2zm0-6v2h18V5H3z',
    close: 'M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
    trash: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM8 9h8v10H8V9zm7.5-5l-1-1h-5l-1 1H5v2h14V4z',
    download: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
    upload: 'M9 16h6v-6h4l-7-7-7 7h4zm-4 2h14v2H5z',
    more: 'M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-6 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
    chevron: 'M16.59 8.59L12 13.17 7.41 8.59 6 10l6 6 6-6z',
    check: 'M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
    handle: 'M4 9h16V7H4v2zm0 4h16v-2H4v2zm0 4h16v-2H4v2z',
    memo: 'M3 18h12v-2H3v2zM3 6v2h18V6H3zm0 7h18v-2H3v2z',
    list: 'M22 7h-9v2h9V7zm0 8h-9v2h9v-2zM5.54 11L2 7.46l1.41-1.41 2.12 2.12 4.24-4.24 1.41 1.41L5.54 11zm0 8L2 15.46l1.41-1.41 2.12 2.12 4.24-4.24 1.41 1.41L5.54 19z',
  };

  const uid = () =>
    (self.crypto && crypto.randomUUID) ? crypto.randomUUID()
      : Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k === 'dataset') Object.assign(e.dataset, v);
        else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const c of kids.flat()) if (c != null && c !== false) e.append(c);
    return e;
  }

  function icon(name, size = 24) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', size);
    svg.setAttribute('height', size);
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('fill', 'currentColor');
    p.setAttribute('d', ICON[name]);
    svg.append(p);
    return svg;
  }

  const cleanText = (s) => s.replace(/[\r\n]+/g, ' ').trim();

  function autoGrow(ta) {
    const y = window.scrollY;
    ta.style.height = 'auto';
    ta.style.height = ta.scrollHeight + 'px';
    if (window.scrollY !== y) window.scrollTo(0, y);
  }

  function caretToEnd(ta) {
    const n = ta.value.length;
    try { ta.setSelectionRange(n, n); } catch (_) { /* noop */ }
  }

  /**
   * 改行（Enter）の検出。keydown は使わず beforeinput / input で判定する。
   * IME の変換確定は改行を挿入しないので、ここでは反応しない。
   */
  function onEnter(ta, cb) {
    ta.addEventListener('beforeinput', (e) => {
      if ((e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') && e.cancelable) {
        e.preventDefault();
        cb();
      }
    });
    ta.addEventListener('input', (e) => {
      if (!/[\r\n]/.test(ta.value)) return;
      const pasted = e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop';
      const pos = ta.selectionStart;
      const before = ta.value.slice(0, pos).replace(/[\r\n]+/g, pasted ? ' ' : '');
      ta.value = before + ta.value.slice(pos).replace(/[\r\n]+/g, pasted ? ' ' : '');
      try { ta.setSelectionRange(before.length, before.length); } catch (_) { /* noop */ }
      if (!pasted) cb();
    });
  }

  /* =========================================================
   * データ
   * ========================================================= */
  function newTab(type) {
    const t = { id: uid(), type, title: DEFAULT_TITLE[type] };
    if (type === 'memo') t.text = '';
    else { t.todo = []; t.done = []; }
    return t;
  }

  const isStr = (x) => typeof x === 'string';

  function validItem(it, depth) {
    if (!it || typeof it !== 'object' || !isStr(it.id) || !isStr(it.text) || typeof it.done !== 'boolean') return false;
    if (depth === 0) return Array.isArray(it.children) && it.children.every((c) => validItem(c, 1));
    return true;
  }

  function validTab(t) {
    if (!t || typeof t !== 'object' || !isStr(t.id) || !isStr(t.title)) return false;
    if (t.type === 'memo') return isStr(t.text);
    if (t.type === 'list') {
      return Array.isArray(t.todo) && Array.isArray(t.done) &&
        t.todo.every((i) => validItem(i, 0)) && t.done.every((i) => validItem(i, 0));
    }
    return false;
  }

  function validData(d) {
    return !!d && typeof d === 'object' &&
      Number.isInteger(d.version) && d.version >= 1 && d.version <= DATA_VERSION &&
      Array.isArray(d.tabs) && d.tabs.every(validTab) &&
      Array.isArray(d.trash) && d.trash.every((x) => x && typeof x.deletedAt === 'number' && validTab(x.tab));
  }

  /** 将来データ形式を変えたときは、ここで古い version から変換する */
  function migrate(d) {
    if (!d || typeof d !== 'object') return d;
    // 例: if (d.version === 1) { ...変換...; d.version = 2; }
    return d;
  }

  /** 余分なプロパティを落とし、親子・完了の整合性を整える */
  function normalize(d) {
    const seen = new Set();
    const id = (x) => {
      let v = isStr(x) && x ? x : uid();
      if (seen.has(v)) v = uid();
      seen.add(v);
      return v;
    };
    const normItem = (it, parentDone) => ({ id: id(it.id), text: cleanText(it.text), done: parentDone || it.done });
    const keep = (it) => it.text !== '';
    const normTab = (t) => {
      const o = { id: id(t.id), type: t.type, title: cleanText(t.title) || DEFAULT_TITLE[t.type] };
      if (t.type === 'memo') { o.text = t.text; return o; }
      const parent = (p, done) => {
        const kids = p.children.map((c) => normItem(c, done)).filter(keep);
        return {
          id: id(p.id), text: cleanText(p.text), done,
          children: [...kids.filter((c) => !c.done), ...kids.filter((c) => c.done)],
        };
      };
      o.todo = t.todo.map((p) => parent(p, false)).filter((p) => p.text || p.children.length);
      o.done = t.done.map((p) => parent(p, true)).filter((p) => p.text || p.children.length);
      return o;
    };
    const tabs = d.tabs.map(normTab);
    const trash = d.trash.map((x) => ({ deletedAt: x.deletedAt, tab: normTab(x.tab) }));
    const activeId = tabs.some((t) => t.id === d.activeId) ? d.activeId : (tabs[0] ? tabs[0].id : null);
    return { version: DATA_VERSION, activeId, tabs, trash };
  }

  function emptyData() {
    return { version: DATA_VERSION, activeId: null, tabs: [], trash: [] };
  }

  function load() {
    let raw = null;
    try { raw = localStorage.getItem(STORAGE_KEY); } catch (_) { /* noop */ }
    if (!raw) return emptyData();
    try {
      const d = migrate(JSON.parse(raw));
      if (validData(d)) return normalize(d);
    } catch (_) { /* fallthrough */ }
    // 読めないデータは消さずに退避しておく
    try { localStorage.setItem(STORAGE_KEY + '-broken-' + Date.now(), raw); } catch (_) { /* noop */ }
    return emptyData();
  }

  let state = load();
  let saveTimer = 0;

  function saveNow() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      // 容量不足など。データは保持されたままなので次の保存で再試行される
    }
  }
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 300);
  }

  function purgeTrash() {
    const now = Date.now();
    const before = state.trash.length;
    state.trash = state.trash.filter((x) => now - x.deletedAt < TRASH_TTL);
    if (state.trash.length !== before) save();
  }

  function ensureTab() {
    if (!state.tabs.length) {
      const t = newTab('memo');
      state.tabs.push(t);
      state.activeId = t.id;
      save();
    }
    if (!state.tabs.some((t) => t.id === state.activeId)) state.activeId = state.tabs[0].id;
  }

  const activeTab = () => state.tabs.find((t) => t.id === state.activeId);
  const getTab = (id) => state.tabs.find((t) => t.id === id);

  function pendingCount(t) {
    let n = 0;
    for (const p of t.todo) {
      if (!p.done && p.text) n++;
      for (const c of p.children) if (!c.done && c.text) n++;
    }
    return n;
  }
  const doneCount = (t) => t.done.reduce((n, p) => n + 1 + p.children.length, 0);
  const firstDoneIndex = (kids) => { const i = kids.findIndex((c) => c.done); return i < 0 ? kids.length : i; };

  /** 項目を探す。section: 'todo' | 'done'、parent: 子の場合の親 */
  function findItem(t, id) {
    for (const section of ['todo', 'done']) {
      const arr = t[section];
      for (let i = 0; i < arr.length; i++) {
        const p = arr[i];
        if (p.id === id) return { item: p, section, parent: null, index: i, list: arr };
        const j = p.children.findIndex((c) => c.id === id);
        if (j >= 0) return { item: p.children[j], section, parent: p, index: j, list: p.children };
      }
    }
    return null;
  }

  function removeItem(t, id) {
    const f = findItem(t, id);
    if (f) f.list.splice(f.index, 1);
  }

  /* =========================================================
   * DOM 参照・UI 状態
   * ========================================================= */
  const tabbar = document.getElementById('tabbar');
  const titlebar = document.getElementById('titlebar');
  const content = document.getElementById('content');
  const fab = document.getElementById('fab');
  const overlayRoot = document.getElementById('overlays');
  const importInput = document.getElementById('importFile');

  const doneOpen = new Set();   // 「実行済み」を開いているタブ（保存しない＝起動時は閉じている）
  let editing = null;           // 編集中の項目 { ta, id, tabId }
  let suppressNextClick = false;
  let endInputOnClick = false;  // 入力中に入力欄の外をタップした

  /* =========================================================
   * 描画
   * ========================================================= */
  function render() {
    renderTabs();
    renderTitle();
    renderContent();
  }

  function renderTabs() {
    const sl = tabbar.scrollLeft;
    const kids = state.tabs.map((t) => {
      const n = t.type === 'list' ? pendingCount(t) : 0;
      return h('button', {
        class: 'tab' + (t.id === state.activeId ? ' active' : ''),
        type: 'button',
        dataset: { id: t.id },
        onclick: () => switchTab(t.id),
      }, h('span', { class: 'tab-label', text: t.title }), n > 0 ? h('span', { class: 'badge', text: String(n) }) : null);
    });
    const menuBtn = h('button', { class: 'menu-btn', type: 'button', 'aria-label': 'メニュー', onclick: openMenu }, icon('more'));
    tabbar.replaceChildren(...kids, menuBtn);
    tabbar.scrollLeft = sl;
  }

  function scrollActiveTabIntoView() {
    const el = tabbar.querySelector('.tab.active');
    if (!el) return;
    const l = el.offsetLeft, r = l + el.offsetWidth;
    if (l < tabbar.scrollLeft) tabbar.scrollLeft = l - 8;
    else if (r > tabbar.scrollLeft + tabbar.clientWidth) tabbar.scrollLeft = r - tabbar.clientWidth + 8;
  }

  function renderTitle() {
    const t = activeTab();
    titlebar.replaceChildren(h('h1', { class: 'title', text: t.title, onclick: editTitle }));
  }

  function editTitle(selectAll) {
    const t = activeTab();
    const ta = h('textarea', { class: 'title-edit', rows: '1', enterkeyhint: 'done', 'aria-label': 'タイトル' });
    ta.value = t.title;
    titlebar.replaceChildren(ta);
    autoGrow(ta);
    ta.focus();
    if (selectAll === true) ta.select();
    else caretToEnd(ta);
    let finished = false;
    const commit = () => {
      if (finished) return;
      finished = true;
      t.title = cleanText(ta.value) || DEFAULT_TITLE[t.type];
      save();
      renderTabs();
      if (t === activeTab()) renderTitle();
    };
    ta.addEventListener('input', () => autoGrow(ta));
    onEnter(ta, () => ta.blur());
    ta.addEventListener('blur', commit);
  }

  function renderContent() {
    flushEdit();
    const t = activeTab();
    fab.hidden = t.type !== 'list';
    if (t.type === 'memo') renderMemo(t);
    else renderList(t);
  }

  /* ---------- メモ ---------- */
  function renderMemo(t) {
    const ta = h('textarea', { class: 'memo-text', placeholder: 'メモ', 'aria-label': 'メモ' });
    ta.value = t.text;
    ta.addEventListener('input', () => {
      t.text = ta.value;
      autoGrow(ta);
      save();
    });
    const card = h('div', { class: 'card memo-card' }, ta);
    card.addEventListener('click', (e) => {
      if (e.target === card) { ta.focus(); caretToEnd(ta); }
    });
    content.replaceChildren(card);
    autoGrow(ta);
  }

  /* ---------- リスト ---------- */
  function renderList(t) {
    flushEdit();
    const parts = [];
    if (t.todo.length) {
      const card = h('div', { class: 'card todo-card' });
      for (const p of t.todo) {
        card.append(buildRow(p, 'todoParent', null));
        for (const c of p.children) card.append(buildRow(c, 'todoChild', p));
      }
      parts.push(card);
    }
    if (t.done.length) {
      const open = doneOpen.has(t.id);
      const card = h('div', { class: 'card done-card' + (open ? ' open' : '') }, buildDoneHead(t));
      if (open) {
        for (const p of t.done) {
          card.append(buildRow(p, 'doneParent', null));
          for (const c of p.children) card.append(buildRow(c, 'doneChild', p));
        }
      }
      parts.push(card);
    }
    parts.push(h('div', { class: 'blank', dataset: { act: 'blank' } }));
    content.replaceChildren(...parts);
  }

  function buildRow(item, role, parent) {
    const child = role === 'todoChild' || role === 'doneChild';
    const check = h('div', { class: 'check', dataset: { act: 'toggle' }, role: 'checkbox', 'aria-checked': String(item.done) },
      h('div', { class: 'ring' }), icon('check'));
    return h('div', {
      class: 'row' + (child ? ' child' : '') + (item.done ? ' done' : ''),
      dataset: { id: item.id, role, pid: parent ? parent.id : null },
    },
      h('div', { class: 'row-main' },
        check,
        h('div', { class: 'text', dataset: { act: 'edit' }, text: item.text }),
        h('div', { class: 'handle', 'aria-label': '長押しで並び替え' }, icon('handle'))));
  }

  function doneLabel(t) { return `実行済み（${doneCount(t)}件）`; }

  function buildDoneHead(t) {
    return h('div', { class: 'row done-head', dataset: { role: 'doneHead' } },
      h('div', { class: 'row-main', dataset: { act: 'toggleDone' } },
        h('div', { class: 'chev' }, icon('chevron')),
        h('div', { class: 'done-label', text: doneLabel(t) })));
  }

  const rowEl = (id) => content.querySelector(`.row[data-id="${CSS.escape(id)}"]`);
  const groupRows = (pid) => {
    const first = rowEl(pid);
    if (!first) return [];
    return [first, ...content.querySelectorAll(`.row[data-pid="${CSS.escape(pid)}"]`)];
  };

  /** 削除などで行を直接取り除いたあと、件数表示や空のカードを整える */
  function refreshMeta() {
    updateBadges();
    const t = activeTab();
    if (t.type !== 'list') return;
    const todoCard = content.querySelector('.todo-card');
    if (todoCard && !todoCard.querySelector('.row')) todoCard.remove();
    const dc = content.querySelector('.done-card');
    if (dc) {
      if (!t.done.length) dc.remove();
      else dc.querySelector('.done-label').textContent = doneLabel(t);
    }
  }

  function updateBadges() {
    for (const btn of tabbar.querySelectorAll('.tab')) {
      const t = getTab(btn.dataset.id);
      if (!t || t.type !== 'list') continue;
      const n = pendingCount(t);
      let b = btn.querySelector('.badge');
      if (n > 0) {
        if (!b) { b = h('span', { class: 'badge' }); btn.append(b); }
        b.textContent = String(n);
      } else if (b) b.remove();
    }
  }

  /* =========================================================
   * 項目の編集
   * ========================================================= */
  function startEdit(id) {
    const t = activeTab();
    const f = findItem(t, id);
    const row = rowEl(id);
    if (!f || !row) return;
    if (editing && editing.id === id) return;
    const textEl = row.querySelector('.text');
    const ta = h('textarea', { class: 'text', rows: '1', enterkeyhint: f.item.done ? 'done' : 'next', 'aria-label': '項目' });
    ta.value = f.item.text;
    ta._orig = f.item.text;
    ta._itemId = id;
    ta._tabId = t.id;
    textEl.replaceWith(ta);
    editing = { ta, id, tabId: t.id };
    autoGrow(ta);
    ta.addEventListener('input', () => {
      const ff = findItem(t, id);
      if (ff) { ff.item.text = ta.value.replace(/[\r\n]+/g, ' '); save(); }
      autoGrow(ta);
    });
    onEnter(ta, () => enterPressed(ta));
    ta.addEventListener('blur', () => commitEdit(ta, true));
    ta.focus();
    caretToEnd(ta);
  }

  /** 編集を確定する。空なら項目を削除する（子を持つ親は元の文字に戻す） */
  function commitEdit(ta, updateDom) {
    if (ta._done) return;
    ta._done = true;
    if (editing && editing.ta === ta) editing = null;
    const t = getTab(ta._tabId);
    const f = t && findItem(t, ta._itemId);
    if (!f) return;
    const text = cleanText(ta.value);
    if (!text && !(f.item.children && f.item.children.length)) {
      f.list.splice(f.index, 1);
      save();
      if (updateDom) {
        const row = ta.closest('.row');
        if (row) row.remove();
        refreshMeta();
      }
      return;
    }
    f.item.text = text || ta._orig;
    save();
    if (updateDom) {
      const row = ta.closest('.row');
      if (row) ta.replaceWith(h('div', { class: 'text', dataset: { act: 'edit' }, text: f.item.text }));
      updateBadges();
    }
  }

  function flushEdit() {
    if (editing) commitEdit(editing.ta, false);
  }

  /** 改行で確定し、同じ階層のすぐ下に次の項目を作る */
  function enterPressed(ta) {
    const t = getTab(ta._tabId);
    const f = t && findItem(t, ta._itemId);
    if (!f) return;
    const text = cleanText(ta.value);
    if (!text || f.section === 'done' || f.item.done) { ta.blur(); return; }
    f.item.text = text;
    const ni = { id: uid(), text: '', done: false };
    const row = ta.closest('.row');
    let newRow;
    if (f.parent) {
      f.parent.children.splice(f.index + 1, 0, ni);
      newRow = buildRow(ni, 'todoChild', f.parent);
      row.after(newRow);
    } else {
      ni.children = [];
      t.todo.splice(f.index + 1, 0, ni);
      newRow = buildRow(ni, 'todoParent', null);
      const g = groupRows(f.item.id);
      g[g.length - 1].after(newRow);
    }
    save();
    startEdit(ni.id); // 古い入力欄は blur で表示に戻る
    updateBadges();
  }

  function addNewItem() {
    const t = activeTab();
    if (t.type !== 'list') return;
    flushEdit();
    const ni = { id: uid(), text: '', done: false, children: [] };
    t.todo.push(ni);
    save();
    renderList(t);
    updateBadges();
    startEdit(ni.id);
  }

  /* =========================================================
   * 項目の操作
   * ========================================================= */
  let toggling = false;
  function toggleItem(id) {
    if (toggling) return;
    const t = activeTab();
    const f = findItem(t, id);
    if (!f) return;
    const row = rowEl(id);
    const apply = () => {
      toggling = false;
      const ff = findItem(t, id);
      if (!ff) return;
      const it = ff.item;
      if (ff.section === 'todo') {
        if (!ff.parent) {
          it.done = true;
          it.children.forEach((c) => { c.done = true; });
          t.todo.splice(ff.index, 1);
          t.done.push(it);
        } else if (!it.done) {
          it.done = true;
          ff.list.splice(ff.index, 1);
          ff.list.push(it);
        } else {
          it.done = false;
          ff.list.splice(ff.index, 1);
          ff.list.splice(firstDoneIndex(ff.list), 0, it);
        }
      } else {
        const p = ff.parent || it;
        p.done = false;
        p.children.forEach((c) => { c.done = false; });
        t.done.splice(t.done.indexOf(p), 1);
        t.todo.push(p);
      }
      save();
      if (activeTab() === t) renderList(t);
      updateBadges();
    };
    if (!f.item.done && row) {
      // チェックを一瞬見せてから移動する
      toggling = true;
      row.classList.add('checking');
      if (f.parent == null) groupRows(id).forEach((r) => r.classList.add('checking'));
      setTimeout(apply, 220);
    } else apply();
  }

  function canIndent(t, f) {
    return f && f.section === 'todo' && !f.parent && f.index > 0 && f.item.children.length === 0;
  }

  function doAction(act, row) {
    const t = activeTab();
    if (act === 'clearDone') {
      t.done = [];
    } else {
      const id = row.dataset.id;
      const f = findItem(t, id);
      if (!f) return;
      if (act === 'delete') {
        f.list.splice(f.index, 1); // 親を消すと子も一緒に消える
      } else if (act === 'indent') {
        if (!canIndent(t, f)) return;
        const prev = t.todo[f.index - 1];
        t.todo.splice(f.index, 1);
        const it = { id: f.item.id, text: f.item.text, done: false };
        prev.children.splice(firstDoneIndex(prev.children), 0, it);
      } else if (act === 'outdent') {
        if (!f.parent) return;
        f.list.splice(f.index, 1);
        const it = { id: f.item.id, text: f.item.text, done: f.item.done, children: [] };
        if (it.done) t.done.push(it);
        else t.todo.splice(t.todo.indexOf(f.parent) + 1, 0, it);
      }
    }
    save();
    renderList(t);
    updateBadges();
  }

  /* =========================================================
   * タップ・長押し・ドラッグ・タブ切り替えのスワイプ
   * ========================================================= */
  const isTyping = () => {
    const a = document.activeElement;
    return !!a && a.tagName === 'TEXTAREA';
  };

  const vibrate = (ms) => {
    if (navigator.vibrate) { try { navigator.vibrate(ms); } catch (_) { /* noop */ } }
  };

  // 入力中に入力欄の外をタップしたら、入力を終えるだけにする（ほかの操作はしない）
  document.addEventListener('pointerdown', (e) => {
    suppressNextClick = false;
    endInputOnClick = false;
    const a = document.activeElement;
    if (a && a.tagName === 'TEXTAREA' && !a.contains(e.target)) {
      e.preventDefault(); // ここでフォーカスを移さない（確定は click で行う）
      endInputOnClick = true;
    }
  }, true);

  document.addEventListener('click', (e) => {
    if (endInputOnClick) {
      endInputOnClick = false;
      const a = document.activeElement;
      if (a && a.tagName === 'TEXTAREA') a.blur();
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    if (suppressNextClick) {
      suppressNextClick = false;
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);

  content.addEventListener('contextmenu', (e) => {
    if (!e.target.closest('textarea')) e.preventDefault();
  });
  tabbar.addEventListener('contextmenu', (e) => e.preventDefault());

  content.addEventListener('click', (e) => {
    const t = activeTab();
    if (t.type !== 'list') return;
    const row = e.target.closest('.row');
    if (row) {
      if (e.target.closest('textarea') || e.target.closest('.handle')) return;
      if (row.classList.contains('done-head')) {
        if (doneOpen.has(t.id)) doneOpen.delete(t.id); else doneOpen.add(t.id);
        renderList(t);
        return;
      }
      const act = e.target.closest('[data-act]');
      if (act && act.dataset.act === 'toggle') toggleItem(row.dataset.id);
      else startEdit(row.dataset.id);
      return;
    }
    if (e.target.closest('.blank')) addNewItem();
  });

  /* ---------- 長押し：つまみ＝並び替え、文字＝メニュー ---------- */
  let g = null;

  content.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (g || activeTab().type !== 'list' || isTyping()) return;
    const row = e.target.closest('.row');
    if (!row) return;
    let kind = null;
    if (e.target.closest('.handle')) kind = 'drag';
    else if (row.classList.contains('done-head') || e.target.closest('.text')) kind = 'menu';
    if (!kind) return;
    g = { pid: e.pointerId, row, kind, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, mode: 'pending' };
    g.timer = setTimeout(kind === 'drag' ? startDrag : startMenu, LONG_PRESS_MS);
  });

  document.addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.pid) return;
    g.x = e.clientX; g.y = e.clientY;
    if (g.mode === 'pending') {
      if (Math.hypot(g.x - g.x0, g.y - g.y0) >= SLOP) { clearTimeout(g.timer); g = null; }
      return;
    }
    if (g.mode === 'drag') g.sorter.move(g.y);
  });

  function endGesture(e) {
    if (!g || e.pointerId !== g.pid) return;
    clearTimeout(g.timer);
    if (g.mode === 'drag') { g.sorter.end(); suppressNextClick = true; }
    else if (g.mode === 'menu') suppressNextClick = true;
    g = null;
  }
  document.addEventListener('pointerup', endGesture);
  document.addEventListener('pointercancel', endGesture);

  function startMenu() {
    if (!g || g.mode !== 'pending') return;
    g.mode = 'menu';
    vibrate(12);
    openRowMenu(g.row, g.x, g.y);
  }

  /** 長押しで出す小さなメニュー */
  function openRowMenu(row, x, y) {
    const t = activeTab();
    let items;
    const role = row.dataset.role;
    if (role === 'doneHead') {
      items = [{ label: '実行済みの項目を削除する', act: 'clearDone', danger: true }];
    } else {
      const f = findItem(t, row.dataset.id);
      if (!f) return;
      if (role === 'todoParent') {
        items = [{ label: 'インデント', act: 'indent', disabled: !canIndent(t, f) }, { label: '削除', act: 'delete', danger: true }];
      } else if (role === 'todoChild') {
        items = [{ label: 'インデント解除', act: 'outdent' }, { label: '削除', act: 'delete', danger: true }];
      } else {
        items = [{ label: '削除', act: 'delete', danger: true }];
      }
    }
    row.classList.add('pressed');
    const box = h('div', { class: 'popup', role: 'menu' }, items.map((it) =>
      h('button', {
        type: 'button',
        role: 'menuitem',
        class: 'popup-item' + (it.danger ? ' danger' : ''),
        disabled: !!it.disabled,
        onclick: () => { closeTopOverlay(); doAction(it.act, row); },
      }, it.label)));
    const node = h('div', { class: 'popup-layer' }, h('div', { class: 'popup-scrim', onclick: closeTopOverlay }), box);
    openOverlay(node, () => row.classList.remove('pressed'));
    // 指の近くに出す（画面からはみ出さないように）
    const bw = box.offsetWidth, bh = box.offsetHeight;
    const left = Math.max(12, Math.min(window.innerWidth - bw - 12, x - bw / 2));
    let top = y + 12;
    if (top + bh > window.innerHeight - 12) top = Math.max(12, y - bh - 12);
    box.style.left = left + 'px';
    box.style.top = top + 'px';
  }

  // ドラッグ中・横スワイプ中はページのスクロールを止める
  document.addEventListener('touchmove', (e) => {
    if ((g && g.mode === 'drag') || (sw && sw.mode === 'h')) e.preventDefault();
  }, { passive: false });

  function startDrag() {
    if (!g || g.mode !== 'pending') return;
    const t = activeTab();
    const id = g.row.dataset.id;
    const f = findItem(t, id);
    if (!f || !rowEl(id)) { g = null; return; }
    let groups, index, onDrop;
    if (!f.parent) {
      const arr = t[f.section];
      groups = arr.map((p) => groupRows(p.id));
      index = f.index;
      onDrop = (a, b) => { arr.splice(b, 0, arr.splice(a, 1)[0]); };
    } else {
      const state0 = f.item.done;
      const same = f.parent.children.filter((c) => c.done === state0);
      const other = f.parent.children.filter((c) => c.done !== state0);
      groups = same.map((c) => [rowEl(c.id)]);
      index = same.indexOf(f.item);
      const parent = f.parent;
      onDrop = (a, b) => {
        same.splice(b, 0, same.splice(a, 1)[0]);
        parent.children = state0 ? [...other, ...same] : [...same, ...other];
      };
    }
    if (groups.some((gr) => !gr.length || gr.some((r) => !r))) { g = null; return; }
    g.mode = 'drag';
    vibrate(18);
    g.sorter = createSorter({
      groups, index, clientY: g.y, scroller: null,
      edges: () => ({ top: titlebar.getBoundingClientRect().bottom, bottom: window.innerHeight }),
      onDrop: (a, b) => { onDrop(a, b); save(); renderList(t); },
    });
  }

  /* ---------- 左右スワイプで隣のタブへ ---------- */
  const EDGE = 20;
  let sw = null;

  document.addEventListener('pointerdown', (e) => {
    sw = null;
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (overlays.length || isTyping()) return;
    if (!e.target.closest('#app') || e.target.closest('.tabbar') || e.target.closest('.handle')) return;
    if (e.clientX < EDGE || e.clientX > window.innerWidth - EDGE) return; // Android の戻るジェスチャーと区別
    sw = { pid: e.pointerId, x0: e.clientX, y0: e.clientY, mode: 'pending' };
  });

  document.addEventListener('pointermove', (e) => {
    if (!sw || e.pointerId !== sw.pid) return;
    if (g && g.mode === 'drag') { sw = null; return; }
    const dx = e.clientX - sw.x0, dy = e.clientY - sw.y0;
    if (sw.mode === 'pending' && Math.hypot(dx, dy) >= SLOP) {
      if (Math.abs(dx) > Math.abs(dy) * 1.5) sw.mode = 'h';
      else { sw = null; return; } // 縦スクロール
    }
  });

  document.addEventListener('pointerup', (e) => {
    if (!sw || e.pointerId !== sw.pid) return;
    const s = sw;
    sw = null;
    if (s.mode !== 'h' || isTyping() || (g && g.mode === 'drag')) return;
    const dx = e.clientX - s.x0, dy = e.clientY - s.y0;
    if (Math.abs(dx) < window.innerWidth * 0.25 || Math.abs(dx) <= Math.abs(dy) * 1.5) return;
    suppressNextClick = true;
    goAdjacentTab(dx < 0 ? 1 : -1);
  });
  document.addEventListener('pointercancel', (e) => { if (sw && e.pointerId === sw.pid) sw = null; });

  function goAdjacentTab(dir) {
    const i = state.tabs.findIndex((t) => t.id === state.activeId);
    const next = state.tabs[i + dir];
    if (!next) return; // その先にタブがない
    switchTab(next.id);
    content.classList.remove('slide-l', 'slide-r');
    void content.offsetWidth;
    content.classList.add(dir > 0 ? 'slide-l' : 'slide-r');
  }

  /**
   * 並び替えの共通処理。groups は「一緒に動く行のまとまり」の配列。
   * scroller が null ならページ全体をスクロールする。
   */
  function createSorter({ groups, index, clientY, scroller, edges, onDrop }) {
    const getScroll = () => (scroller ? scroller.scrollTop : window.scrollY);
    const scrollBy = (d) => { if (scroller) scroller.scrollTop += d; else window.scrollBy(0, d); };
    const s0 = getScroll();
    const units = groups.map((els) => {
      const a = els[0].getBoundingClientRect();
      const b = els[els.length - 1].getBoundingClientRect();
      return { els, top: a.top + s0, h: b.bottom - a.top };
    });
    const me = units[index];
    const H = me.h;
    const last = units[units.length - 1];
    const minDy = units[0].top - me.top;
    const maxDy = last.top + last.h - (me.top + H);
    for (const u of units) {
      for (const el of u.els) {
        el.style.transition = u === me ? 'none' : 'transform .15s ease';
        if (u === me) el.classList.add('lifted');
      }
    }
    let y = clientY;
    const y0 = clientY;
    let target = index;
    let raf = 0;

    function update() {
      let dy = (y - y0) + (getScroll() - s0);
      dy = Math.max(minDy, Math.min(maxDy, dy));
      for (const el of me.els) el.style.transform = `translateY(${dy}px)`;
      const top = me.top + dy, bottom = top + H;
      let k = index;
      for (let j = index + 1; j < units.length; j++) if (bottom > units[j].top + units[j].h / 2) k = j;
      for (let j = index - 1; j >= 0; j--) if (top < units[j].top + units[j].h / 2) k = j;
      target = k;
      units.forEach((u, j) => {
        if (u === me) return;
        let off = 0;
        if (j > index && j <= k) off = -H;
        else if (j < index && j >= k) off = H;
        for (const el of u.els) el.style.transform = off ? `translateY(${off}px)` : '';
      });
    }

    function loop() {
      const { top, bottom } = edges();
      const zone = 64;
      let v = 0;
      if (y < top + zone) v = -(top + zone - y) / 4;
      else if (y > bottom - zone) v = (y - (bottom - zone)) / 4;
      if (v) {
        v = Math.max(-18, Math.min(18, v));
        const before = getScroll();
        scrollBy(v);
        if (getScroll() !== before) update();
      }
      raf = requestAnimationFrame(loop);
    }

    update();
    raf = requestAnimationFrame(loop);

    return {
      move(cy) { y = cy; update(); },
      end() {
        cancelAnimationFrame(raf);
        for (const u of units) for (const el of u.els) {
          el.style.transform = '';
          el.style.transition = '';
          el.classList.remove('lifted');
        }
        if (target !== index) onDrop(index, target);
      },
    };
  }

  fab.addEventListener('click', addNewItem);

  /* =========================================================
   * タブ操作
   * ========================================================= */
  function switchTab(id) {
    if (id === state.activeId) return;
    if (editing) editing.ta.blur();
    state.activeId = id;
    save();
    render();
    window.scrollTo(0, 0);
    scrollActiveTabIntoView();
  }

  function createTab(type) {
    flushEdit();
    const t = newTab(type);
    state.tabs.push(t);
    state.activeId = t.id;
    save();
    render();
    window.scrollTo(0, 0);
    scrollActiveTabIntoView();
    editTitle(true); // すぐにタイトルを入力できるようにする（初期タイトルは全選択）
  }

  function deleteActiveTab() {
    flushEdit();
    const i = state.tabs.findIndex((x) => x.id === state.activeId);
    if (i < 0) return;
    const [t] = state.tabs.splice(i, 1);
    state.trash.push({ deletedAt: Date.now(), tab: t });
    doneOpen.delete(t.id);
    const next = state.tabs[Math.min(i, state.tabs.length - 1)];
    state.activeId = next ? next.id : null;
    ensureTab();
    save();
    render();
    window.scrollTo(0, 0);
    scrollActiveTabIntoView();
  }

  function restoreTab(entry) {
    state.trash = state.trash.filter((x) => x !== entry);
    state.tabs.push(entry.tab);
    save();
    renderTabs();
  }

  /* =========================================================
   * オーバーレイ（シート・ダイアログ）と戻るボタン
   * ========================================================= */
  const overlays = [];
  let skipPops = 0;

  function openOverlay(node, onClose) {
    if (editing) editing.ta.blur();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    overlayRoot.append(node);
    const o = { node, onClose, closing: false };
    overlays.push(o);
    history.pushState({ overlay: overlays.length }, '');
    node.getBoundingClientRect();
    requestAnimationFrame(() => node.classList.add('show'));
    return o;
  }

  function removeOverlay(o) {
    o.node.classList.remove('show');
    if (o.onClose) o.onClose();
    setTimeout(() => o.node.remove(), 230);
  }

  window.addEventListener('popstate', () => {
    if (skipPops > 0) { skipPops--; return; }
    const o = overlays.pop();
    if (o) removeOverlay(o);
  });

  function closeTopOverlay() {
    const o = overlays[overlays.length - 1];
    if (!o || o.closing) return;
    o.closing = true;
    history.back();
  }

  function closeAllOverlays() {
    const n = overlays.length;
    if (!n) return;
    while (overlays.length) removeOverlay(overlays.pop());
    skipPops = 1;
    history.go(-n);
  }

  function openSheet() {
    const panel = h('div', { class: 'sheet-panel' });
    const node = h('div', { class: 'sheet' }, h('div', { class: 'scrim', onclick: closeTopOverlay }), panel);
    openOverlay(node);
    return {
      panel,
      set(...children) { panel.replaceChildren(h('div', { class: 'grabber' }), ...children); },
      close: closeTopOverlay,
    };
  }

  function openDialog({ title, message, buttons }) {
    const box = h('div', { class: 'dialog-box', role: 'dialog', 'aria-modal': 'true' },
      title ? h('h2', { text: title }) : null,
      message ? h('p', { text: message }) : null,
      h('div', { class: 'dialog-actions' }, buttons.map((b) =>
        h('button', { type: 'button', text: b.label, onclick: () => (b.run ? b.run() : closeTopOverlay()) }))));
    const node = h('div', { class: 'dialog' }, h('div', { class: 'scrim', onclick: closeTopOverlay }), box);
    openOverlay(node);
  }

  /* =========================================================
   * メニュー（項目はこの配列に追加していく）
   * ========================================================= */
  const MENU_ITEMS = [
    { label: '新規作成', icon: 'add', run: (s) => showNewView(s) },
    { label: 'タブの並び替え', icon: 'reorder', run: (s) => showReorderView(s) },
    { label: 'タブの削除', icon: 'close', run: (s) => { s.close(); deleteActiveTab(); } },
    { label: 'ゴミ箱', icon: 'trash', run: (s) => showTrashView(s) },
    { label: 'エクスポート', icon: 'download', run: (s) => { exportData(); s.close(); } },
    { label: 'インポート', icon: 'upload', run: () => importInput.click() },
  ];

  function sheetItem(iconName, label, onclick) {
    return h('button', { type: 'button', class: 'sheet-item', onclick }, icon(iconName), h('span', { text: label }));
  }

  function openMenu() {
    const s = openSheet();
    s.set(h('div', { class: 'sheet-scroll' }, MENU_ITEMS.map((m) => sheetItem(m.icon, m.label, () => m.run(s)))));
  }

  function showNewView(s) {
    s.set(
      h('div', { class: 'sheet-title', text: '新規作成' }),
      h('div', { class: 'sheet-scroll' },
        sheetItem('memo', 'メモ', () => { s.close(); createTab('memo'); }),
        sheetItem('list', 'リスト', () => { s.close(); createTab('list'); })));
  }

  function showReorderView(s) {
    const scroll = h('div', { class: 'sheet-scroll' });
    const build = () => {
      scroll.replaceChildren(...state.tabs.map((t) => {
        const handle = h('div', { class: 'handle', 'aria-label': '並び替え' }, icon('handle'));
        const row = h('div', { class: 'reorder-row', dataset: { id: t.id } },
          handle, h('div', { class: 'kind' }, icon(t.type === 'memo' ? 'memo' : 'list', 20)), h('div', { class: 'name', text: t.title }));
        handle.addEventListener('pointerdown', (e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          e.preventDefault();
          const rows = [...scroll.querySelectorAll('.reorder-row')];
          const sorter = createSorter({
            groups: rows.map((r) => [r]),
            index: rows.indexOf(row),
            clientY: e.clientY,
            scroller: scroll,
            edges: () => { const r = scroll.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; },
            onDrop: (a, b) => {
              state.tabs.splice(b, 0, state.tabs.splice(a, 1)[0]);
              save();
              renderTabs();
              build();
            },
          });
          if (navigator.vibrate) { try { navigator.vibrate(12); } catch (_) { /* noop */ } }
          const mv = (ev) => { if (ev.pointerId === e.pointerId) sorter.move(ev.clientY); };
          const up = (ev) => {
            if (ev.pointerId !== e.pointerId) return;
            document.removeEventListener('pointermove', mv);
            document.removeEventListener('pointerup', up);
            document.removeEventListener('pointercancel', up);
            sorter.end();
          };
          document.addEventListener('pointermove', mv);
          document.addEventListener('pointerup', up);
          document.addEventListener('pointercancel', up);
        });
        return row;
      }));
    };
    build();
    s.set(h('div', { class: 'sheet-title', text: 'タブの並び替え' }), scroll);
  }

  function remainText(ms) {
    if (ms < 60 * 1000) return 'まもなく完全に削除';
    const totalMin = Math.floor(ms / 60000);
    const hh = Math.floor(totalMin / 60), mm = totalMin % 60;
    return hh > 0 ? `あと${hh}時間${mm}分で完全に削除` : `あと${mm}分で完全に削除`;
  }

  function showTrashView(s) {
    const scroll = h('div', { class: 'sheet-scroll' });
    const build = () => {
      purgeTrash();
      const now = Date.now();
      const list = [...state.trash].sort((a, b) => b.deletedAt - a.deletedAt);
      if (!list.length) {
        scroll.replaceChildren(h('div', { class: 'sheet-empty', text: 'ゴミ箱は空です' }));
        return;
      }
      scroll.replaceChildren(...list.map((x) => h('div', { class: 'trash-row' },
        h('div', { class: 'trash-info' },
          h('div', { class: 'trash-name', text: x.tab.title }),
          h('div', { class: 'trash-meta', text: `${TYPE_LABEL[x.tab.type]}・${remainText(x.deletedAt + TRASH_TTL - now)}` })),
        h('button', { type: 'button', class: 'pill-btn', text: '元に戻す', onclick: () => { restoreTab(x); build(); } }))));
    };
    build();
    s.set(h('div', { class: 'sheet-title', text: 'ゴミ箱' }), scroll);
  }

  /* =========================================================
   * エクスポート・インポート
   * ========================================================= */
  function ymd(d = new Date()) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
  }

  function exportData() {
    flushEdit();
    saveNow();
    const data = { app: 'memo', version: DATA_VERSION, exportedAt: new Date().toISOString(), activeId: state.activeId, tabs: state.tabs, trash: state.trash };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: `memo-backup-${ymd()}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  function showError(message) {
    openDialog({ title: 'インポートできません', message, buttons: [{ label: 'OK' }] });
  }

  importInput.addEventListener('change', async () => {
    const file = importInput.files && importInput.files[0];
    importInput.value = '';
    if (!file) return;
    let data;
    try {
      data = migrate(JSON.parse(await file.text()));
    } catch (_) {
      showError('JSON ファイルとして読み込めませんでした。今のデータは変更していません。');
      return;
    }
    if (!validData(data) || (data.app != null && data.app !== 'memo')) {
      showError('このアプリのバックアップ形式ではありません。今のデータは変更していません。');
      return;
    }
    openDialog({
      title: 'データを置き換えますか？',
      message: '今あるすべてのタブとゴミ箱が、選んだファイルの内容に置き換わります。',
      buttons: [
        { label: 'キャンセル' },
        {
          label: '置き換える',
          run: () => {
            flushEdit();
            state = normalize(data);
            purgeTrash();
            ensureTab();
            saveNow();
            doneOpen.clear();
            closeAllOverlays();
            render();
            window.scrollTo(0, 0);
            scrollActiveTabIntoView();
          },
        },
      ],
    });
  });

  /* =========================================================
   * 起動
   * ========================================================= */
  window.addEventListener('resize', () => {
    for (const ta of document.querySelectorAll('textarea')) autoGrow(ta);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveNow();
    else {
      const n = state.trash.length;
      purgeTrash();
      if (n !== state.trash.length) saveNow();
    }
  });
  window.addEventListener('pagehide', saveNow);

  purgeTrash();
  ensureTab();
  saveNow();
  render();
  scrollActiveTabIntoView();

  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persisted().then((p) => { if (!p) navigator.storage.persist(); }).catch(() => {});
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
})();
