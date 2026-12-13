'use strict';
(() => {
  /* =========================================================
   * 定数・ユーティリティ
   * ========================================================= */
  const STORAGE_KEY = 'memo-app-data';
  const DATA_VERSION = 3;
  const CHANGELOG = self.CHANGELOG || []; // changelog.js（更新履歴）。先頭がアプリのバージョン
  const APP_VERSION = CHANGELOG.length ? CHANGELOG[0].version : '';
  const REC_ID = 'recurring';
  const REC_TAB = { id: REC_ID, type: 'recurring', title: '定期' };
  const DAILY_ID = 'daily';
  const DAILY_TAB = { id: DAILY_ID, type: 'daily', title: '毎日' };
  const FIXED_TABS = [DAILY_TAB, REC_TAB]; // 常にタブ列の右端に、この順で並ぶ
  const isFixed = (id) => FIXED_TABS.some((t) => t.id === id);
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
    edit: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
    back: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z',
    history: 'M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.954 8.954 0 0 0 13 21a9 9 0 0 0 0-18zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z',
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

  const isDateKey = (x) => isStr(x) && /^\d{4}-\d{2}-\d{2}$/.test(x);

  function validRuleEntry(e) {
    return !!e && typeof e === 'object' && isDateKey(e.from) &&
      Array.isArray(e.months) && e.months.length > 0 && e.months.every((m) => Number.isInteger(m) && m >= 1 && m <= 12) &&
      Number.isInteger(e.week) && e.week >= 1 && e.week <= 5 &&
      Number.isInteger(e.dow) && e.dow >= 0 && e.dow <= 6;
  }

  function validRecurring(r) {
    return !!r && typeof r === 'object' &&
      Array.isArray(r.rules) && r.rules.every((x) => x && isStr(x.id) && isStr(x.name) &&
        Array.isArray(x.history) && x.history.length > 0 && x.history.every(validRuleEntry)) &&
      !!r.checks && typeof r.checks === 'object' && !Array.isArray(r.checks);
  }

  function validDaily(x) {
    return !!x && typeof x === 'object' &&
      Array.isArray(x.items) && x.items.every((i) => i && isStr(i.id) && isStr(i.name) &&
        isDateKey(i.added) && (i.deleted == null || isDateKey(i.deleted))) &&
      !!x.checks && typeof x.checks === 'object' && !Array.isArray(x.checks) &&
      Object.entries(x.checks).every(([k, v]) => isDateKey(k) && Array.isArray(v) && v.every(isStr));
  }

  function validData(d) {
    return !!d && typeof d === 'object' &&
      d.version === DATA_VERSION &&
      Array.isArray(d.tabs) && d.tabs.every(validTab) &&
      Array.isArray(d.trash) && d.trash.every((x) => x && typeof x.deletedAt === 'number' && validTab(x.tab)) &&
      validRecurring(d.recurring) &&
      validDaily(d.daily);
  }

  /** 古い version のデータを今の形式に変換する（元のデータは失わない） */
  function migrate(d) {
    if (!d || typeof d !== 'object') return d;
    if (d.version === 1) {
      // v1 → v2：空の定期タブのデータを足すだけ
      d = { ...d, version: 2, recurring: { rules: [], checks: {} } };
    }
    if (d.version === 2) {
      // v2 → v3：空の毎日タブのデータを足すだけ
      d = { ...d, version: 3, daily: { items: [], checks: {} } };
    }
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
    const rules = d.recurring.rules.map((r) => ({
      id: id(r.id),
      name: cleanText(r.name),
      history: r.history
        .map((e) => ({ from: e.from, months: [...new Set(e.months)].sort((a, b) => a - b), week: e.week, dow: e.dow }))
        .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0)),
    })).filter((r) => r.name);
    const checks = {};
    for (const [k, v] of Object.entries(d.recurring.checks)) if (v === true) checks[k] = true;
    const items = d.daily.items
      .map((i) => ({ id: i.id, name: cleanText(i.name), added: i.added, deleted: i.deleted || null }))
      .filter((i, n, all) => i.name && all.findIndex((x) => x.id === i.id) === n);
    const dailyChecks = {};
    for (const [k, v] of Object.entries(d.daily.checks)) {
      const ids = [...new Set(v)].filter((x) => items.some((i) => i.id === x));
      if (ids.length) dailyChecks[k] = ids;
    }
    const activeId = (isFixed(d.activeId) || tabs.some((t) => t.id === d.activeId)) ? d.activeId : (tabs[0] ? tabs[0].id : null);
    return { version: DATA_VERSION, activeId, tabs, trash, recurring: { rules, checks }, daily: { items, checks: dailyChecks } };
  }

  function emptyData() {
    return { version: DATA_VERSION, activeId: null, tabs: [], trash: [], recurring: { rules: [], checks: {} }, daily: { items: [], checks: {} } };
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
    if (!isFixed(state.activeId) && !state.tabs.some((t) => t.id === state.activeId)) state.activeId = state.tabs[0].id;
  }

  const getTab = (id) => FIXED_TABS.find((t) => t.id === id) || state.tabs.find((t) => t.id === id);
  const activeTab = () => getTab(state.activeId);
  const tabOrder = () => [...state.tabs, ...FIXED_TABS].map((t) => t.id);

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
  const tabsEl = document.getElementById('tabs');
  const page = document.getElementById('page');
  const titlebar = document.getElementById('titlebar');
  const content = document.getElementById('content');
  const fab = document.getElementById('fab');
  const overlayRoot = document.getElementById('overlays');
  const importInput = document.getElementById('importFile');

  const doneOpen = new Set();   // 「実行済み」を開いているタブ（保存しない＝起動時は閉じている）
  let editing = null;           // 編集中の項目 { ta, id, tabId }
  let suppressNextClick = false;

  /* =========================================================
   * 描画
   * ========================================================= */
  function render() {
    renderTabs();
    renderTitle();
    renderContent();
  }

  function badgeCount(t) {
    if (t.type === 'list') return pendingCount(t);
    if (t.type === 'recurring') return recDueCount();
    if (t.type === 'daily') return dailyPendingCount();
    return 0;
  }

  function renderTabs() {
    const sl = tabsEl.scrollLeft;
    const kids = [...state.tabs, ...FIXED_TABS].map((t) => {
      const n = badgeCount(t);
      return h('button', {
        class: 'tab' + (t.id === state.activeId ? ' active' : ''),
        type: 'button',
        dataset: { id: t.id },
        onclick: () => switchTab(t.id),
      }, h('span', { class: 'tab-label', text: t.title }), n > 0 ? h('span', { class: 'badge', text: String(n) }) : null);
    });
    tabsEl.replaceChildren(...kids);
    tabsEl.scrollLeft = sl;
  }

  /** 選んだタブをタブ列の中央に持ってくる（左右に余白があるので端のタブも中央に来る） */
  // ブラウザの smooth スクロールは描き直しと同時だと止まることがあるので、自前で動かす
  let tabScrollAnim = 0;
  function centerActiveTab(smooth) {
    const el = tabsEl.querySelector('.tab.active');
    if (!el) return;
    cancelAnimationFrame(tabScrollAnim);
    const max = tabsEl.scrollWidth - tabsEl.clientWidth;
    const to = Math.max(0, Math.min(max, el.offsetLeft + el.offsetWidth / 2 - tabsEl.clientWidth / 2));
    const from = tabsEl.scrollLeft;
    if (!smooth || Math.abs(to - from) < 1) { tabsEl.scrollLeft = to; return; }
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / SLIDE_MS);
      tabsEl.scrollLeft = from + (to - from) * (1 - Math.pow(1 - p, 3));
      if (p < 1) tabScrollAnim = requestAnimationFrame(step);
    };
    tabScrollAnim = requestAnimationFrame(step);
  }
  tabsEl.addEventListener('touchstart', () => cancelAnimationFrame(tabScrollAnim), { passive: true });

  /** タイトル部分を作る。preview は隣のタブを見せるための仮表示用（操作できない） */
  function buildTitle(t, preview) {
    if (isFixed(t.id)) {
      // 毎日・定期タブのタイトルは固定。右に編集ボタンを置く
      return h('div', { class: preview ? 'titlebar' : null },
        h('div', { class: 'title-row' },
          h('h1', { class: 'title fixed', text: t.title }),
          h('button', { class: 'icon-btn', type: 'button', 'aria-label': `${t.title}の編集`, onclick: preview ? null : openTabEditor }, icon('edit'))));
    }
    return h('div', { class: preview ? 'titlebar' : null },
      h('h1', { class: 'title', text: t.title, onclick: preview ? null : editTitle }));
  }

  /** 固定タブのタイトル右の編集ボタン */
  function openTabEditor() {
    if (state.activeId === DAILY_ID) openDailyEditor(); else openRecEditor();
  }

  function renderTitle() {
    titlebar.replaceChildren(...buildTitle(activeTab(), false).childNodes);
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
    renderTabBody(t, content);
  }
  /** target は本文、またはスワイプ中に隣のタブを見せる仮の画面 */
  function renderTabBody(t, target) {
    if (t.type === 'memo') renderMemo(t, target);
    else if (t.type === 'recurring') renderRecurring(target);
    else if (t.type === 'daily') renderDaily(target);
    else renderList(t, target);
  }

  /* ---------- メモ ---------- */
  function renderMemo(t, target = content) {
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
    target.replaceChildren(card);
    autoGrow(ta);
  }

  /* ---------- リスト ---------- */
  function renderList(t, target = content) {
    if (target === content) flushEdit();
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
    target.replaceChildren(...parts);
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
      if (!t || t.type === 'memo') continue;
      const n = badgeCount(t);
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

  /**
   * 入力中に入力欄の外を押したとき：押した対象を pointerdown の時点で特定して覚えておき、
   * 指を離したら「入力の確定・保存 → その操作」の順に実行する。
   * （確定時の再描画やキーボードの開閉で要素や位置が変わっても、押した操作を失わない）
   * keep: true の操作は、キーボードを閉じずにフォーカスを次の入力欄へ直接移す。
   */
  function resolveInputTap(target) {
    const inDaily = dailyEditor && dailyEditor.resolveTap(target);
    if (inDaily) return inDaily;
    const tab = target.closest('.tabbar .tab');
    if (tab) return { run: () => switchTab(tab.dataset.id) };
    if (target.closest('.menu-btn')) return { run: openMenu };
    if (target.closest('#fab')) return { keep: true, run: addNewItem };
    if (target.closest('#titlebar .title') && !target.closest('.title.fixed')) return { keep: true, run: () => editTitle() };
    if (target.closest('#titlebar .icon-btn')) return { run: openTabEditor };
    if (target.closest('#content')) {
      const t = activeTab();
      if (t.type === 'recurring') {
        const chk = target.closest('.rec-row .check');
        if (chk) { const key = chk.closest('.rec-row').dataset.key; return { run: () => toggleOccurrence(key) }; }
        return { run: () => {} };
      }
      if (t.type === 'list') {
        const row = target.closest('.row');
        if (row && row.classList.contains('done-head')) {
          return { run: () => { if (doneOpen.has(t.id)) doneOpen.delete(t.id); else doneOpen.add(t.id); renderList(t); } };
        }
        if (row && target.closest('.check')) { const id = row.dataset.id; return { run: () => toggleItem(id) }; }
        if (row && target.closest('.text') && !(editing && editing.id === row.dataset.id)) {
          const id = row.dataset.id;
          return { keep: true, run: () => startEdit(id) };
        }
      }
      return { run: () => {} }; // 空白など：入力を終えるだけ
    }
    // シートや定期の詳細画面のボタンなど：確定してから、押した要素をそのまま押す
    const btn = target.closest('button, .chip, [role="button"]');
    if (btn) {
      return {
        run: () => {
          if (!btn.isConnected || btn.disabled) return;
          suppressNextClick = false; // この click は通し、あとから来る本物の click だけを無視する
          btn.click();
          suppressNextClick = true;
        },
      };
    }
    return { run: () => {} };
  }

  let inputTap = null;

  document.addEventListener('pointerdown', (e) => {
    suppressNextClick = false;
    inputTap = null;
    const a = document.activeElement;
    if (!a || a.tagName !== 'TEXTAREA' || a.contains(e.target)) return;
    if (e.target.closest('textarea, input')) return; // 別の入力欄はブラウザに任せる
    e.preventDefault(); // フォーカスを今は動かさない（キーボードを閉じない）
    inputTap = { pid: e.pointerId, x0: e.clientX, y0: e.clientY, action: resolveInputTap(e.target) };
  }, true);

  document.addEventListener('pointermove', (e) => {
    if (inputTap && e.pointerId === inputTap.pid &&
      Math.hypot(e.clientX - inputTap.x0, e.clientY - inputTap.y0) >= SLOP) inputTap = null; // スクロールなど
  }, true);
  document.addEventListener('pointercancel', () => { inputTap = null; }, true);

  document.addEventListener('pointerup', (e) => {
    const it = inputTap;
    inputTap = null;
    if (!it || e.pointerId !== it.pid) return;
    if (g && g.mode !== 'pending') return;      // 長押しメニュー・並び替えになった
    if (sw && sw.mode === 'h') return;          // タブ切り替えのスワイプ
    suppressNextClick = true;                   // このあと来る click は使わない
    const a = document.activeElement;
    if (!it.action.keep && a && a.tagName === 'TEXTAREA') a.blur(); // 確定・保存してキーボードを閉じる
    it.action.run();                            // keep の操作は、フォーカスを次の入力欄へ直接移す
  }, true);

  document.addEventListener('click', (e) => {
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
    if (t.type === 'recurring') {
      // 定期のメイン画面でできるのは ○ でのチェックだけ
      const chk = e.target.closest('.rec-row .check');
      if (chk) toggleOccurrence(chk.closest('.rec-row').dataset.key);
      return;
    }
    if (t.type === 'daily') {
      // 毎日のメイン画面でできるのはトグルだけ（行のどこを押してもよい）
      const r = e.target.closest('.daily-row');
      if (r) toggleDailyRow(r);
      return;
    }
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

  /* ---------- 長押し：つまみ＝並び替え、文字＝メニュー（リストと定期の編集画面で共通） ---------- */
  let g = null;

  /**
   * root の中の長押しを扱う。
   * kindOf(e) → { kind: 'drag' | 'menu', row } または null
   * startDrag(row, clientY) → createSorter の戻り値（並び替えできなければ null）
   * openMenu(row, x, y) → 長押しメニューを出す
   */
  function bindPress(root, { enabled, kindOf, startDrag, openMenu }) {
    root.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (g || (enabled && !enabled())) return;
      const k = kindOf(e);
      if (!k) return;
      const st = { pid: e.pointerId, row: k.row, kind: k.kind, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, mode: 'pending' };
      g = st;
      st.timer = setTimeout(() => {
        if (g !== st || st.mode !== 'pending') return;
        inputTap = null;
        if (isTyping()) document.activeElement.blur(); // 入力を確定・保存してキーボードを閉じる
        if (!st.row.isConnected) { g = null; return; }  // 確定で行が消えた（空の項目）
        if (st.kind === 'drag') {
          const sorter = startDrag(st.row, st.y);
          if (!sorter) { g = null; return; }
          st.sorter = sorter;
          st.mode = 'drag';
          vibrate(18);
        } else {
          st.mode = 'menu';
          vibrate(12);
          openMenu(st.row, st.x, st.y);
        }
      }, LONG_PRESS_MS);
    });
  }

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

  /** 指の近くに出す小さなメニュー。items: { label, danger, disabled, run } */
  function openPopupMenu(items, x, y, onClose) {
    const box = h('div', { class: 'popup', role: 'menu' }, items.map((it) =>
      h('button', {
        type: 'button',
        role: 'menuitem',
        class: 'popup-item' + (it.danger ? ' danger' : ''),
        disabled: !!it.disabled,
        onclick: () => { closeTopOverlay(); it.run(); },
      }, it.label)));
    const node = h('div', { class: 'popup-layer' }, h('div', { class: 'popup-scrim', onclick: closeTopOverlay }), box);
    openOverlay(node, onClose);
    const bw = box.offsetWidth, bh = box.offsetHeight;
    const left = Math.max(12, Math.min(window.innerWidth - bw - 12, x - bw / 2));
    let top = y + 12;
    if (top + bh > window.innerHeight - 12) top = Math.max(12, y - bh - 12);
    box.style.left = left + 'px';
    box.style.top = top + 'px';
  }

  /** リストの項目の長押しメニュー */
  function openRowMenu(row, x, y) {
    const t = activeTab();
    let items;
    const role = row.dataset.role;
    const item = (label, act, extra) => ({ label, ...extra, run: () => doAction(act, row) });
    if (role === 'doneHead') {
      items = [item('実行済みの項目を削除する', 'clearDone', { danger: true })];
    } else {
      const f = findItem(t, row.dataset.id);
      if (!f) return;
      if (role === 'todoParent') items = [item('インデント', 'indent', { disabled: !canIndent(t, f) }), item('削除', 'delete', { danger: true })];
      else if (role === 'todoChild') items = [item('インデント解除', 'outdent'), item('削除', 'delete', { danger: true })];
      else items = [item('削除', 'delete', { danger: true })];
    }
    row.classList.add('pressed');
    openPopupMenu(items, x, y, () => row.classList.remove('pressed'));
  }

  // ドラッグ中・横スワイプ中はページのスクロールを止める
  document.addEventListener('touchmove', (e) => {
    if ((g && g.mode === 'drag') || (sw && sw.mode === 'h')) e.preventDefault();
  }, { passive: false });

  /** リストの項目の並び替えを始める */
  function startListDrag(row, clientY) {
    const t = activeTab();
    const id = row.dataset.id;
    const f = findItem(t, id);
    if (!f || !rowEl(id)) return null;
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
    if (groups.some((gr) => !gr.length || gr.some((r) => !r))) return null;
    return createSorter({
      groups, index, clientY, scroller: null,
      edges: () => ({ top: titlebar.getBoundingClientRect().bottom, bottom: window.innerHeight }),
      onDrop: (a, b) => { onDrop(a, b); save(); renderList(t); },
    });
  }

  bindPress(content, {
    enabled: () => activeTab().type === 'list',
    kindOf: (e) => {
      const row = e.target.closest('.row');
      if (!row) return null;
      if (e.target.closest('.handle')) return { kind: 'drag', row };
      if (row.classList.contains('done-head') || e.target.closest('.text')) return { kind: 'menu', row };
      return null;
    },
    startDrag: startListDrag,
    openMenu: openRowMenu,
  });

  /* ---------- 左右スワイプで隣のタブへ（指に合わせて本文が動く） ---------- */
  const EDGE = 20;
  const SLIDE_MS = 250;
  const SLIDE_EASE = 'cubic-bezier(.2, .8, .2, 1)';
  let sw = null;
  let sliding = false; // 切り替えのアニメーション中

  /** テキストを選択中（選択範囲のつまみを動かしている）か */
  function hasTextSelection() {
    const a = document.activeElement;
    if (a && a.tagName === 'TEXTAREA' && a.selectionStart !== a.selectionEnd) return true;
    const s = window.getSelection && window.getSelection();
    return !!s && !s.isCollapsed && String(s).length > 0;
  }

  document.addEventListener('pointerdown', (e) => {
    sw = null;
    if (sliding || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (overlays.length) return; // シート・定期の編集画面などでは切り替えない
    if (!e.target.closest('#page') || e.target.closest('.handle')) return;
    if (e.clientX < EDGE || e.clientX > window.innerWidth - EDGE) return; // Android の戻るジェスチャーと区別
    sw = { pid: e.pointerId, x0: e.clientX, y0: e.clientY, mode: 'pending' };
  });

  document.addEventListener('pointermove', (e) => {
    if (!sw || e.pointerId !== sw.pid) return;
    if (g && g.mode === 'drag') { cancelSwipe(); return; }
    const dx = e.clientX - sw.x0, dy = e.clientY - sw.y0;
    if (sw.mode === 'pending') {
      if (Math.hypot(dx, dy) < SLOP) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.5 && !hasTextSelection()) beginSwipe();
      else { sw = null; return; } // 縦スクロール
    }
    if (sw.mode === 'h') moveSwipe(dx);
  });

  document.addEventListener('pointerup', (e) => {
    if (!sw || e.pointerId !== sw.pid) return;
    const s = sw;
    sw = null;
    if (s.mode !== 'h') return;
    suppressNextClick = true;
    const dx = e.clientX - s.x0, dy = e.clientY - s.y0;
    const ok = s.next && !(g && g.mode === 'drag') &&
      Math.abs(dx) >= window.innerWidth * 0.25 && Math.abs(dx) > Math.abs(dy) * 1.5 && Math.sign(dx) === -s.dir;
    if (ok) finishSwipe(s); else revertSwipe(s);
  });
  document.addEventListener('pointercancel', (e) => {
    if (sw && e.pointerId === sw.pid) cancelSwipe();
  });

  function cancelSwipe() {
    const s = sw;
    sw = null;
    if (s && s.mode === 'h') revertSwipe(s);
  }

  function beginSwipe() {
    sw.mode = 'h';
    sw.peeks = {};
    page.style.transition = 'none';
    page.style.willChange = 'transform';
  }

  /** 隣のタブの本文を、横から見せるための仮の画面を作る */
  function buildPeek(tabId, dir) {
    const t = getTab(tabId);
    const top = Math.max(0, tabbar.getBoundingClientRect().bottom);
    const peekContent = h('div', { class: 'content' });
    const peek = h('div', { class: 'peek', style: `top:${top}px` }, buildTitle(t, true), peekContent);
    document.body.append(peek);
    renderTabBody(t, peekContent);
    if (t.type === 'recurring') {
      const target = peekContent.querySelector('.rec-row:not(.done)');
      const label = target && peekContent.querySelector(`.rec-date[data-date="${CSS.escape(target.dataset.date)}"]`);
      if (label) peek.scrollTop = label.offsetTop - peek.querySelector('.titlebar').offsetHeight - 4;
    }
    peek.style.transform = `translateX(${dir * window.innerWidth}px)`;
    return peek;
  }

  function moveSwipe(dx) {
    const dir = dx < 0 ? 1 : -1; // 1: 右のタブへ、-1: 左のタブへ
    const order = tabOrder();
    const next = order[order.indexOf(state.activeId) + dir];
    sw.dir = dir;
    sw.next = next;
    for (const [d, p] of Object.entries(sw.peeks)) if (Number(d) !== dir) p.style.visibility = 'hidden';
    if (!next) {
      // その先にタブがない：ゴムのように少しだけ動く
      const x = dir < 0 ? Math.min(dx * 0.3, 60) : Math.max(dx * 0.3, -60);
      page.style.transform = `translateX(${x}px)`;
      return;
    }
    if (!sw.peeks[dir]) sw.peeks[dir] = buildPeek(next, dir);
    const peek = sw.peeks[dir];
    peek.style.visibility = '';
    page.style.transform = `translateX(${dx}px)`;
    peek.style.transform = `translateX(${dx + dir * window.innerWidth}px)`;
  }

  function cleanupPeeks(s) {
    for (const p of Object.values(s.peeks || {})) p.remove();
  }

  /** 条件を満たさなかった：元のタブにスライドして戻る */
  function revertSwipe(s) {
    sliding = true;
    page.style.transition = `transform ${SLIDE_MS}ms ${SLIDE_EASE}`;
    page.style.transform = '';
    const peek = s.peeks && s.peeks[s.dir];
    if (peek) {
      peek.style.transition = `transform ${SLIDE_MS}ms ${SLIDE_EASE}`;
      peek.style.transform = `translateX(${s.dir * window.innerWidth}px)`;
    }
    setTimeout(() => {
      page.style.transition = '';
      page.style.willChange = '';
      cleanupPeeks(s);
      sliding = false;
    }, SLIDE_MS + 20);
  }

  /** 条件を満たした：隣のタブがスライドして出てくる */
  function finishSwipe(s) {
    sliding = true;
    // 切り替える前に入力内容を確定して保存し、キーボードを閉じる
    const a = document.activeElement;
    if (a && a.tagName === 'TEXTAREA') a.blur();
    const peek = s.peeks[s.dir];
    const W = window.innerWidth;
    page.style.transition = `transform ${SLIDE_MS}ms ${SLIDE_EASE}`;
    page.style.transform = `translateX(${-s.dir * W}px)`;
    peek.style.transition = `transform ${SLIDE_MS}ms ${SLIDE_EASE}`;
    peek.style.transform = 'translateX(0)';
    setTimeout(() => {
      page.style.transition = 'none';
      page.style.transform = '';
      page.style.willChange = '';
      sliding = false;
      switchTab(s.next, { animate: false });
      cleanupPeeks(s);
    }, SLIDE_MS + 10);
  }

  function goAdjacentTab(dir) {
    const order = tabOrder();
    const next = order[order.indexOf(state.activeId) + dir];
    if (next) switchTab(next);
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
  document.getElementById('menuBtn').addEventListener('click', openMenu);

  /* =========================================================
   * タブ操作
   * ========================================================= */
  /**
   * タブを切り替える。毎回本文の一番上から表示する（定期タブは直近の未実行の予定の位置）。
   * animate: タップで切り替えたときに、位置関係に合わせた向きでスライドさせる
   */
  function switchTab(id, { animate = true } = {}) {
    if (id === state.activeId || sliding) return;
    const a = document.activeElement;
    if (a && a.tagName === 'TEXTAREA') a.blur(); // 入力を確定・保存
    const order = tabOrder();
    const dir = order.indexOf(id) > order.indexOf(state.activeId) ? 1 : -1;
    state.activeId = id;
    save();
    render();
    window.scrollTo(0, 0);
    centerActiveTab(true);
    if (id === REC_ID) scrollRecToNext();
    if (animate && page.animate) {
      page.animate(
        [{ transform: `translateX(${dir * 30}%)`, opacity: 0.35 }, { transform: 'none', opacity: 1 }],
        { duration: SLIDE_MS, easing: SLIDE_EASE });
    }
  }

  function createTab(type) {
    flushEdit();
    const t = newTab(type);
    state.tabs.push(t);
    state.activeId = t.id;
    save();
    render();
    window.scrollTo(0, 0);
    centerActiveTab(false);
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
    centerActiveTab(false);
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
  // シートを閉じる（履歴を戻る）ときに、ブラウザがスクロール位置を勝手に戻さないようにする
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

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

  /*
   * 戻る操作でアプリを閉じないよう、履歴を常に 1 つ積んでおく。
   * Chrome はユーザー操作なしに積んだ履歴を戻る操作で飛ばすことがあるため、最初の操作のときに積む。
   */
  let backArmed = false;
  function armBack() {
    history.pushState({ app: 'base' }, '');
    backArmed = true;
  }
  document.addEventListener('pointerdown', () => { if (!backArmed) armBack(); }, true);

  window.addEventListener('popstate', () => {
    if (skipPops > 0) { skipPops--; return; }
    const o = overlays.pop();
    if (o) { removeOverlay(o); return; } // シート・ダイアログ・編集画面を 1 つ閉じる
    armBack(); // 何も開いていない：何もせず、履歴を積み直す（アプリを閉じない）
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
    { label: 'タブの削除', icon: 'close', disabled: () => isFixed(state.activeId), run: (s) => { s.close(); deleteActiveTab(); } },
    { label: 'ゴミ箱', icon: 'trash', run: (s) => showTrashView(s) },
    { label: 'エクスポート', icon: 'download', run: (s) => { exportData(); s.close(); } },
    { label: 'インポート', icon: 'upload', run: () => importInput.click() },
    { label: '更新履歴', icon: 'history', run: () => openChangelog() },
  ];

  function sheetItem(iconName, label, onclick, disabled) {
    return h('button', { type: 'button', class: 'sheet-item', onclick, disabled: !!disabled }, icon(iconName), h('span', { text: label }));
  }

  function openMenu() {
    const s = openSheet();
    s.set(h('div', { class: 'sheet-scroll' }, MENU_ITEMS.map((m) =>
      sheetItem(m.icon, m.label, () => m.run(s), m.disabled && m.disabled())),
      APP_VERSION ? h('div', { class: 'menu-version', text: `バージョン ${APP_VERSION}` }) : null));
  }

  /** 更新履歴の画面（見るだけ）。メニューの上に開き、戻るとメニューに戻る */
  function openChangelog() {
    const scr = openScreen('更新履歴');
    scr.body.append(...CHANGELOG.map((c, i) => h('section', { class: 'card log-card' },
      h('div', { class: 'log-head' },
        h('span', { class: 'log-version', text: c.version }),
        h('span', { class: 'log-date', text: c.date.replaceAll('-', '/') }),
        i === 0 ? h('span', { class: 'log-current', text: '現在のバージョン' }) : null),
      h('ul', { class: 'log-list' }, c.changes.map((x) => h('li', { text: x }))))));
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
   * 定期タブ
   * 日付はすべて端末のローカル時刻で扱う（toISOString は UTC になるので使わない）
   * ========================================================= */
  const DOW = '日月火水木金土';
  const WEEK_LABEL = { 1: '第1', 2: '第2', 3: '第3', 4: '第4', 5: '最終' };
  const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const MONTH_PRESETS = [
    { label: '毎月', months: ALL_MONTHS },
    { label: '奇数月', months: [1, 3, 5, 7, 9, 11] },
    { label: '偶数月', months: [2, 4, 6, 8, 10, 12] },
    { label: '3の倍数月', months: [3, 6, 9, 12] },
  ];

  const pad2 = (n) => String(n).padStart(2, '0');
  function dateKey(y, m, d) { return `${y}-${pad2(m)}-${pad2(d)}`; }
  function todayKey() { const d = new Date(); return dateKey(d.getFullYear(), d.getMonth() + 1, d.getDate()); }
  function parseKey(k) { const [y, m, d] = k.split('-').map(Number); return { y, m, d }; }
  const dowOf = (y, m, d) => new Date(y, m - 1, d).getDay();
  const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

  /** y 年 m 月の「第 w ○曜日」の日。w = 5 は最終 */
  function nthWeekday(y, m, w, dow) {
    if (w === 5) {
      const last = new Date(y, m, 0).getDate();
      return last - ((dowOf(y, m, last) - dow + 7) % 7);
    }
    return 1 + ((dow - dowOf(y, m, 1) + 7) % 7) + 7 * (w - 1);
  }

  const curRule = (r) => r.history[r.history.length - 1];
  const occKey = (r, date) => `${r.id}|${date}`; // チェックの記録は「ルールID＋日付」
  const findRule = (id) => state.recurring.rules.find((r) => r.id === id);

  function ruleText(e) {
    const ms = e.months.length === 12 ? '毎月' : e.months.join('・') + '月';
    return `${ms} ${WEEK_LABEL[e.week]}${DOW[e.dow]}曜`;
  }

  function dateLabel(k) {
    const { y, m, d } = parseKey(k);
    const s = `${m}/${d}(${DOW[dowOf(y, m, d)]})`;
    return y === new Date().getFullYear() ? s : `${y}/${s}`;
  }

  /** 1 つの項目の予定日（登録日から今年の 12/31 まで、昇順）。変更履歴ごとに、その期間のルールで作る */
  function occurrencesOf(r) {
    const endYear = new Date().getFullYear();
    const end = `${endYear}-12-31`;
    const startYear = parseKey(r.history[0].from).y;
    const out = [];
    r.history.forEach((e, i) => {
      const until = i + 1 < r.history.length ? r.history[i + 1].from : null; // この日より前まで
      for (let y = startYear; y <= endYear; y++) {
        for (const m of e.months) {
          const k = dateKey(y, m, nthWeekday(y, m, e.week, e.dow));
          if (k >= e.from && k <= end && (!until || k < until)) out.push(k);
        }
      }
    });
    return out.sort();
  }

  /** すべての項目の予定を日付順に（同じ日は編集画面の並び順） */
  function allOccurrences() {
    const list = [];
    state.recurring.rules.forEach((r, order) => {
      if (!r.name) return; // 登録中（名前未入力）の項目は出さない
      for (const date of occurrencesOf(r)) list.push({ rule: r, date, order, key: occKey(r, date) });
    });
    list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.order - b.order));
    return list;
  }

  /** 件数バッジ：予定日が今日以前で、まだチェックしていない予定 */
  function recDueCount() {
    const t = todayKey();
    const checks = state.recurring.checks;
    return allOccurrences().filter((o) => o.date <= t && !checks[o.key]).length;
  }

  function checkEl() {
    return h('div', { class: 'check' }, h('div', { class: 'ring' }), icon('check'));
  }

  /* ---------- メイン画面 ---------- */
  function renderRecurring(target = content) {
    const occ = allOccurrences();
    const today = todayKey();
    const checks = state.recurring.checks;
    if (!occ.length) {
      target.replaceChildren(h('div', {
        class: 'rec-empty',
        text: state.recurring.rules.length ? '今年の予定はありません' : 'タイトル右の編集ボタンから、定期的な予定を登録できます',
      }));
      return;
    }
    const parts = [];
    let card = null, cur = null;
    for (const o of occ) {
      if (o.date !== cur) {
        cur = o.date;
        parts.push(h('div', { class: 'rec-date' + (o.date === today ? ' today' : ''), dataset: { date: o.date }, text: dateLabel(o.date) }));
        card = h('div', { class: 'card rec-day' });
        parts.push(card);
      }
      const done = !!checks[o.key];
      card.append(h('div', {
        class: 'row rec-row' + (done ? ' done' : '') + (!done && o.date < today ? ' overdue' : ''),
        dataset: { key: o.key, date: o.date },
      }, h('div', { class: 'row-main' }, checkEl(), h('div', { class: 'text', text: o.rule.name }))));
    }
    parts.push(h('div', { class: 'rec-spacer' }));
    target.replaceChildren(...parts);
  }

  function toggleOccurrence(key) {
    const checks = state.recurring.checks;
    if (checks[key]) delete checks[key]; else checks[key] = true;
    save();
    // 並びは変えず、その行の表示だけ変える（スクロール位置を保つ）
    const row = content.querySelector(`.rec-row[data-key="${CSS.escape(key)}"]`);
    if (row) {
      const done = !!checks[key];
      row.classList.toggle('done', done);
      row.classList.toggle('overdue', !done && row.dataset.date < todayKey());
    }
    updateBadges();
  }

  /** 直近の未実行の予定が、固定タイトルのすぐ下に来るようにスクロールする */
  function scrollRecToNext() {
    const target = content.querySelector('.rec-row:not(.done)');
    if (!target) return;
    const label = content.querySelector(`.rec-date[data-date="${CSS.escape(target.dataset.date)}"]`) || target;
    const y = label.getBoundingClientRect().top + window.scrollY - titlebar.offsetHeight - 4;
    window.scrollTo(0, Math.max(0, y));
  }

  /* ---------- 項目（ルール）の操作 ---------- */
  function newRule() {
    const r = { id: uid(), name: '', history: [{ from: todayKey(), months: [...ALL_MONTHS], week: 1, dow: 0 }] };
    state.recurring.rules.push(r);
    save();
    return r;
  }

  function deleteRule(id) {
    const rec = state.recurring;
    rec.rules = rec.rules.filter((r) => r.id !== id);
    const prefix = id + '|';
    for (const k of Object.keys(rec.checks)) if (k.startsWith(prefix)) delete rec.checks[k];
    save();
  }

  /**
   * ルールを変更する。今日より前の予定は自動でチェック済みにし、
   * 今日からは新しいルールを適用する（変更履歴として残す）。
   */
  function changeRule(r, patch) {
    const t = todayKey();
    const cur = curRule(r);
    const next = {
      from: t,
      months: patch.months ? [...patch.months].sort((a, b) => a - b) : cur.months,
      week: patch.week ?? cur.week,
      dow: patch.dow ?? cur.dow,
    };
    if (sameSet(cur.months, next.months) && cur.week === next.week && cur.dow === next.dow) return;
    for (const d of occurrencesOf(r)) if (d < t) state.recurring.checks[occKey(r, d)] = true;
    if (cur.from >= t) Object.assign(cur, { months: next.months, week: next.week, dow: next.dow });
    else r.history.push(next);
    save();
  }

  /* ---------- 全画面（編集画面・詳細画面） ---------- */
  function openScreen(titleText, onClose) {
    const body = h('div', { class: 'screen-body' });
    const node = h('div', { class: 'screen' },
      h('div', { class: 'screen-head' },
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': '戻る', onclick: closeTopOverlay }, icon('back')),
        h('div', { class: 'screen-title', text: titleText })),
      body);
    // タブ列は見えたまま、押せない状態にする（画面はタブ列の下に出す）
    if (!openScreens) window.scrollTo(0, 0);
    node.style.top = Math.max(0, tabbar.getBoundingClientRect().bottom) + 'px';
    openScreens++;
    document.body.classList.add('screen-open');
    openOverlay(node, () => {
      openScreens--;
      if (!openScreens) document.body.classList.remove('screen-open');
      if (onClose) onClose();
    });
    return { node, body };
  }
  let openScreens = 0;

  /** 編集画面：ルールの一覧 */
  function openRecEditor() {
    const scr = openScreen('定期の編集', () => {
      updateBadges();
      if (state.activeId === REC_ID) { renderRecurring(); scrollRecToNext(); }
    });
    const list = h('div', { class: 'card rule-card' });
    const empty = h('div', { class: 'rec-empty', text: '右下の＋ボタンで、定期的な予定を登録します' });
    scr.body.append(list, empty);

    const build = () => {
      const rules = state.recurring.rules.filter((r) => r.name);
      list.replaceChildren(...rules.map((r) => h('div', { class: 'row rule-row', dataset: { id: r.id } },
        h('div', { class: 'row-main' },
          h('div', { class: 'rule-text' },
            h('div', { class: 'rule-name', text: r.name }),
            h('div', { class: 'rule-desc', text: ruleText(curRule(r)) })),
          h('div', { class: 'handle', 'aria-label': '長押しで並び替え' }, icon('handle'))))));
      list.hidden = !rules.length;
      empty.hidden = !!rules.length;
    };
    build();

    scr.node.append(h('button', {
      class: 'fab', type: 'button', 'aria-label': '予定を追加',
      onclick: () => openRuleDetail(newRule(), true, build),
    }, icon('add', 28)));

    list.addEventListener('click', (e) => {
      const row = e.target.closest('.rule-row');
      if (!row || !e.target.closest('.rule-text')) return;
      const r = findRule(row.dataset.id);
      if (r) openRuleDetail(r, false, build);
    });

    bindPress(list, {
      kindOf: (e) => {
        const row = e.target.closest('.rule-row');
        if (!row) return null;
        if (e.target.closest('.handle')) return { kind: 'drag', row };
        if (e.target.closest('.rule-text')) return { kind: 'menu', row };
        return null;
      },
      startDrag: (row, clientY) => {
        const rows = [...list.querySelectorAll('.rule-row')];
        return createSorter({
          groups: rows.map((x) => [x]),
          index: rows.indexOf(row),
          clientY,
          scroller: scr.body,
          edges: () => { const b = scr.body.getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; },
          onDrop: (a, b) => {
            const arr = state.recurring.rules;
            const ids = rows.map((x) => x.dataset.id);
            ids.splice(b, 0, ids.splice(a, 1)[0]);
            arr.sort((p, q) => ids.indexOf(p.id) - ids.indexOf(q.id));
            save();
            build();
          },
        });
      },
      openMenu: (row, x, y) => {
        row.classList.add('pressed');
        openPopupMenu([{ label: '削除', danger: true, run: () => { deleteRule(row.dataset.id); build(); } }],
          x, y, () => row.classList.remove('pressed'));
      },
    });
  }

  /** 詳細画面：項目名・ルールの変更と、その項目の予定一覧 */
  function openRuleDetail(r, isNew, onDone) {
    const origName = r.name;
    const scr = openScreen(isNew ? '予定の登録' : '予定の詳細', () => {
      r.name = cleanText(r.name);
      if (!r.name) {
        if (isNew) deleteRule(r.id); // 名前を入れずに戻ったら登録しない
        else r.name = origName;
      }
      save();
      onDone();
    });

    const name = h('textarea', { class: 'field-input', rows: '1', enterkeyhint: 'done', placeholder: '項目名（例：洗濯機の槽洗浄）', 'aria-label': '項目名' });
    name.value = r.name;
    name.addEventListener('input', () => {
      r.name = name.value.replace(/[\r\n]+/g, ' ');
      autoGrow(name);
      save();
    });
    onEnter(name, () => name.blur());

    const ruleBox = h('div');
    const summary = h('div', { class: 'rule-summary' });
    const occCard = h('div', { class: 'card occ-card' });

    const chip = (label, on, onclick) => h('button', { type: 'button', class: 'chip' + (on ? ' on' : ''), onclick }, label);
    const field = (label, ...kids) => h('div', { class: 'field' }, h('div', { class: 'field-label', text: label }), ...kids);
    const change = (patch) => { changeRule(r, patch); draw(); };

    function draw() {
      const e = curRule(r);
      ruleBox.replaceChildren(
        field('月',
          h('div', { class: 'chips' }, MONTH_PRESETS.map((p) => chip(p.label, sameSet(e.months, p.months), () => change({ months: p.months })))),
          h('div', { class: 'chips months' }, ALL_MONTHS.map((m) => chip(`${m}月`, e.months.includes(m), () => {
            const ms = e.months.includes(m) ? e.months.filter((x) => x !== m) : [...e.months, m];
            if (ms.length) change({ months: ms }); // 月が 0 個にはならないようにする
          })))),
        field('週', h('div', { class: 'chips' }, [1, 2, 3, 4, 5].map((w) => chip(WEEK_LABEL[w], e.week === w, () => change({ week: w }))))),
        field('曜日', h('div', { class: 'chips' }, [0, 1, 2, 3, 4, 5, 6].map((d) => chip(DOW[d], e.dow === d, () => change({ dow: d }))))));
      summary.textContent = ruleText(e);

      const today = todayKey();
      const checks = state.recurring.checks;
      const dates = occurrencesOf(r);
      occCard.replaceChildren(...(dates.length ? dates.map((d) => {
        const done = !!checks[occKey(r, d)];
        return h('div', { class: 'row rec-row static' + (done ? ' done' : '') + (!done && d < today ? ' overdue' : '') },
          h('div', { class: 'row-main' }, checkEl(), h('div', { class: 'text', text: dateLabel(d) })));
      }) : [h('div', { class: 'rec-empty small', text: '今年の予定はありません' })]));
    }
    draw();

    scr.body.append(
      field('項目名', name),
      ruleBox,
      summary,
      h('div', { class: 'field-label section', text: '予定' }),
      occCard);
    autoGrow(name);
    if (isNew) name.focus();
  }

  /* =========================================================
   * 毎日タブ
   * 項目: { id, name, added, deleted }（added / deleted は日付キー。deleted が null なら今もある項目）
   * 記録: checks[日付] = チェック済みの項目 ID の一覧。日付が変わると、記録のない新しい日になる（＝リセット）
   * ========================================================= */
  /** その日に存在していた項目（並び順は編集画面のとおり） */
  const dailyItemsOn = (date) => state.daily.items.filter((it) =>
    it.name && it.added <= date && (!it.deleted || date < it.deleted));
  const isDailyChecked = (date, id) => (state.daily.checks[date] || []).includes(id);
  const dailyDoneCount = (date) => dailyItemsOn(date).filter((it) => isDailyChecked(date, it.id)).length;
  const dailyPendingCount = () => dailyItemsOn(todayKey()).length - dailyDoneCount(todayKey());

  function setDailyCheck(date, id, on) {
    const checks = state.daily.checks;
    const ids = (checks[date] || []).filter((x) => x !== id);
    if (on) ids.push(id);
    if (ids.length) checks[date] = ids; else delete checks[date];
    save();
  }

  function dailyRow(it, date) {
    const on = isDailyChecked(date, it.id);
    return h('div', { class: 'row daily-row' + (on ? ' on' : ''), dataset: { id: it.id, date }, role: 'switch', 'aria-checked': String(on), 'aria-label': it.name },
      h('div', { class: 'row-main' },
        h('div', { class: 'text', text: it.name }),
        h('div', { class: 'switch' }, h('div', { class: 'knob' }))));
  }

  /** 行のトグルを切り替える（メイン画面と履歴で共通）。並びは変えず、その行の表示だけ変える */
  function toggleDailyRow(row) {
    const { id, date } = row.dataset;
    const on = !isDailyChecked(date, id);
    setDailyCheck(date, id, on);
    row.classList.toggle('on', on);
    row.setAttribute('aria-checked', String(on));
    updateBadges();
  }

  /* ---------- メイン画面 ---------- */
  function renderDaily(target = content) {
    const today = todayKey();
    const items = dailyItemsOn(today);
    target.replaceChildren(
      h('div', { class: 'daily-today', text: dateLabel(today) }),
      items.length
        ? h('div', { class: 'card' }, items.map((it) => dailyRow(it, today)))
        : h('div', { class: 'rec-empty', text: '右上の編集ボタンから項目を追加' }));
  }

  /* ---------- 項目の操作 ---------- */
  function newDailyItem(afterId) {
    const items = state.daily.items;
    const it = { id: uid(), name: '', added: todayKey(), deleted: null };
    const i = items.findIndex((x) => x.id === afterId);
    items.splice(i < 0 ? items.length : i + 1, 0, it);
    save();
    return it;
  }

  /** 今日から消す。昨日までの履歴には残す（今日追加した項目は、残る日がないので完全に消す） */
  function deleteDailyItem(id) {
    const d = state.daily;
    const it = d.items.find((x) => x.id === id);
    if (!it) return;
    const today = todayKey();
    setDailyCheck(today, id, false);
    if (!it.name || it.added >= today) {
      d.items = d.items.filter((x) => x !== it);
      for (const date of Object.keys(d.checks)) setDailyCheck(date, id, false);
    } else it.deleted = today;
    save();
  }

  /* ---------- 編集画面（［項目］と［履歴］） ---------- */
  let dailyEditor = null; // 開いている間だけ { resolveTap, refresh }
  const HISTORY_CHUNK = 60; // 履歴は下にスクロールするたびに、この日数ずつ描き足す

  function openDailyEditor() {
    let mode = 'items';
    let cur = null; // 入力中の { ta, it, orig }
    const scr = openScreen('毎日の編集', () => {
      if (cur) { const ta = cur.ta; commit(cur); ta.blur(); }
      dailyEditor = null;
      updateBadges();
      if (state.activeId === DAILY_ID) renderDaily();
    });
    const seg = (key, label) => h('button', { type: 'button', role: 'tab', dataset: { mode: key }, onclick: () => setMode(key) }, label);
    const segs = h('div', { class: 'segments', role: 'tablist' }, seg('items', '項目'), seg('history', '履歴'));
    scr.body.before(segs);
    const list = h('div', { class: 'card' });
    const empty = h('div', { class: 'rec-empty', text: '右下の＋ボタンで、毎日やることを追加します' });
    const historyEl = h('div');
    const add = h('button', { class: 'fab', type: 'button', 'aria-label': '項目を追加', onclick: () => addItem() }, icon('add', 28));
    scr.body.append(list, empty, historyEl);
    scr.node.append(add);

    function setMode(m) {
      mode = m;
      for (const b of segs.children) {
        b.classList.toggle('on', b.dataset.mode === m);
        b.setAttribute('aria-selected', String(b.dataset.mode === m));
      }
      add.hidden = m !== 'items';
      historyEl.hidden = m !== 'history';
      if (m === 'items') buildItems();
      else { list.hidden = empty.hidden = true; buildHistory(); }
      scr.body.scrollTop = 0;
    }

    /* ［項目］ */
    const findActive = (id) => state.daily.items.find((x) => x.id === id && !x.deleted);
    const itemRow = (id) => list.querySelector(`.row[data-id="${CSS.escape(id)}"]`);
    const buildItemRow = (it) => h('div', { class: 'row daily-item', dataset: { id: it.id } },
      h('div', { class: 'row-main' },
        h('div', { class: 'text', text: it.name }),
        h('div', { class: 'handle', 'aria-label': '長押しで並び替え' }, icon('handle'))));
    const showEmpty = () => {
      const none = !list.querySelector('.row');
      list.hidden = none;
      empty.hidden = !none;
    };
    function buildItems() {
      list.replaceChildren(...state.daily.items.filter((x) => !x.deleted).map(buildItemRow));
      showEmpty();
    }

    function startItemEdit(id) {
      const it = findActive(id), row = itemRow(id);
      if (!it || !row || (cur && cur.it === it)) return;
      const ta = h('textarea', { class: 'text', rows: '1', enterkeyhint: 'next', 'aria-label': '項目' });
      ta.value = it.name;
      const e = { ta, it, orig: it.name };
      row.querySelector('.text').replaceWith(ta);
      const prev = cur;
      cur = e;
      autoGrow(ta);
      ta.addEventListener('input', () => {
        // 空にしている途中は元の名前のままにしておく（過去の履歴の名前を失わないため）
        it.name = cleanText(ta.value) || e.orig;
        autoGrow(ta);
        save();
      });
      onEnter(ta, () => {
        if (!cleanText(ta.value)) { ta.blur(); return; }
        it.name = cleanText(ta.value);
        insertItem(newDailyItem(it.id), row);
      });
      ta.addEventListener('blur', () => commit(e));
      ta.focus(); // 前の入力欄は blur で確定される（キーボードは開いたまま）
      if (prev) commit(prev);
      caretToEnd(ta);
    }

    /** 入力を確定する。空なら項目を削除する（リストと同じ） */
    function commit(e) {
      if (e.done) return;
      e.done = true;
      if (cur === e) cur = null;
      const row = e.ta.closest('.row');
      const name = cleanText(e.ta.value);
      e.it.name = name || e.orig;
      if (name) e.ta.replaceWith(h('div', { class: 'text', text: name }));
      else {
        deleteDailyItem(e.it.id);
        if (row) row.remove();
        showEmpty();
      }
      save();
      updateBadges();
    }

    function insertItem(it, afterRow) {
      const row = buildItemRow(it);
      if (afterRow) afterRow.after(row); else list.append(row);
      showEmpty();
      startItemEdit(it.id);
      row.scrollIntoView({ block: 'nearest' });
    }
    const addItem = () => insertItem(newDailyItem(), null);

    list.addEventListener('click', (e) => {
      const tx = e.target.closest('.text');
      if (tx && tx.tagName !== 'TEXTAREA') startItemEdit(tx.closest('.row').dataset.id);
    });

    bindPress(list, {
      kindOf: (e) => {
        const row = e.target.closest('.row');
        if (!row) return null;
        if (e.target.closest('.handle')) return { kind: 'drag', row };
        if (e.target.closest('.text')) return { kind: 'menu', row };
        return null;
      },
      startDrag: (row, clientY) => {
        const rows = [...list.querySelectorAll('.row')];
        return createSorter({
          groups: rows.map((x) => [x]),
          index: rows.indexOf(row),
          clientY,
          scroller: scr.body,
          edges: () => { const b = scr.body.getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; },
          onDrop: (a, b) => {
            // 削除済みの項目（履歴用）の位置はそのままにして、今ある項目だけを並べ替える
            const act = state.daily.items.filter((x) => !x.deleted);
            act.splice(b, 0, act.splice(a, 1)[0]);
            state.daily.items = state.daily.items.map((x) => (x.deleted ? x : act.shift()));
            save();
            buildItems();
          },
        });
      },
      openMenu: (row, x, y) => {
        row.classList.add('pressed');
        openPopupMenu([{ label: '削除', danger: true, run: () => { deleteDailyItem(row.dataset.id); buildItems(); updateBadges(); } }],
          x, y, () => row.classList.remove('pressed'));
      },
    });

    /* ［履歴］ */
    let shown = 0; // 今日から何日前まで描いたか
    let firstDay = null;
    const countText = (date) => `${dailyDoneCount(date)}/${dailyItemsOn(date).length}`;
    function appendDays(n) {
      const t = parseKey(todayKey());
      for (let i = 0; i < n && firstDay; i++) {
        const x = new Date(t.y, t.m - 1, t.d - shown);
        const date = dateKey(x.getFullYear(), x.getMonth() + 1, x.getDate());
        if (date < firstDay) return;
        shown++;
        const items = dailyItemsOn(date);
        historyEl.append(h('section', { class: 'daily-day' },
          h('div', { class: 'rec-date' + (shown === 1 ? ' today' : '') },
            h('span', { text: dateLabel(date) }), h('span', { class: 'daily-count', text: countText(date) })),
          items.length ? h('div', { class: 'card' }, items.map((it) => dailyRow(it, date))) : null));
      }
    }
    function buildHistory() {
      const days = Math.max(HISTORY_CHUNK, shown);
      shown = 0;
      historyEl.replaceChildren();
      firstDay = state.daily.items.filter((x) => x.name).map((x) => x.added).sort()[0] || null;
      if (firstDay) appendDays(days);
      else historyEl.append(h('div', { class: 'rec-empty', text: '項目を追加すると、ここに毎日の結果が並びます' }));
    }
    historyEl.addEventListener('click', (e) => {
      const row = e.target.closest('.daily-row');
      if (!row) return;
      toggleDailyRow(row);
      row.closest('.daily-day').querySelector('.daily-count').textContent = countText(row.dataset.date);
    });
    scr.body.addEventListener('scroll', () => {
      if (mode === 'history' && scr.body.scrollTop + scr.body.clientHeight > scr.body.scrollHeight - 1000) appendDays(HISTORY_CHUNK);
    }, { passive: true });

    dailyEditor = {
      /** 入力中に外を押したとき、キーボードを開いたまま次の入力へ移る操作 */
      resolveTap(target) {
        if (add.contains(target)) return { keep: true, run: addItem };
        const tx = target.closest('.daily-item .text');
        if (tx) { const id = tx.closest('.row').dataset.id; return { keep: true, run: () => startItemEdit(id) }; }
        return null;
      },
      /** 日付が変わったとき */
      refresh() {
        if (mode !== 'history') return;
        const y = scr.body.scrollTop;
        buildHistory();
        scr.body.scrollTop = y;
      },
    };
    setMode('items');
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
    const data = {
      app: 'memo', version: DATA_VERSION, exportedAt: new Date().toISOString(),
      activeId: state.activeId, tabs: state.tabs, trash: state.trash, recurring: state.recurring, daily: state.daily,
    };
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
      message: '今あるすべてのタブ（毎日・定期を含む）とゴミ箱が、選んだファイルの内容に置き換わります。',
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
            centerActiveTab(false);
            if (state.activeId === REC_ID) scrollRecToNext();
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

  let lastDay = todayKey();
  /** 日付が変わっていたら、毎日タブをリセットし（新しい日の表示にする）、件数と表示を更新する */
  function checkDay() {
    const d = todayKey();
    if (d === lastDay) return;
    lastDay = d;
    updateBadges();
    if (state.activeId === REC_ID && !overlays.length) { renderRecurring(); scrollRecToNext(); }
    if (state.activeId === DAILY_ID) renderDaily();
    if (dailyEditor) dailyEditor.refresh();
  }
  /** 開いたままでも 0 時ちょうどに切り替える。端末の時刻の変更に備えて、長くても 1 分ごとに確かめる */
  function watchDay() {
    checkDay();
    const n = new Date();
    const midnight = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1);
    setTimeout(watchDay, Math.min(60000, midnight - n + 20));
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveNow();
    else {
      const n = state.trash.length;
      purgeTrash();
      if (n !== state.trash.length) saveNow();
      checkDay();
    }
  });
  window.addEventListener('pagehide', saveNow);

  purgeTrash();
  ensureTab();
  saveNow();
  render();
  centerActiveTab(false);
  if (state.activeId === REC_ID) scrollRecToNext();

  watchDay();

  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persisted().then((p) => { if (!p) navigator.storage.persist(); }).catch(() => {});
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
})();
