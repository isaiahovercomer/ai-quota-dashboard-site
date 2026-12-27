(() => {
  'use strict';
  const HEADERS = [
    ['content-security-policy', 'CSP'],
    ['x-frame-options', 'XFO'],
    ['x-content-type-options', 'nosniff'],
    ['referrer-policy', 'Referrer'],
  ];
  const LEVEL = { ok: '正常', warn: '提醒', error: '異常' };
  const state = { data: null, level: 'all', category: 'all', query: '', history: [], expanded: new Set() };

  const $ = (id) => document.getElementById(id);
  function el(tag, props, children) {
    const node = document.createElement(tag);
    if (props) for (const [k, v] of Object.entries(props)) {
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else node.setAttribute(k, v);
    }
    for (const c of children || []) node.append(c);
    return node;
  }
  function taipei(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(d) + '（台北）';
  }
  function setMessage(text, isError) {
    const m = $('load-message');
    m.textContent = text;
    m.classList.toggle('error', Boolean(isError));
  }
  function validate(data) {
    if (!data || typeof data !== 'object') return '檔案內容不是 JSON 物件。';
    if (!data.summary || !Array.isArray(data.sites) || !Array.isArray(data.alerts)) return '格式不符：缺少 summary、sites 或 alerts。';
    for (const s of data.sites) {
      if (!s || typeof s.id !== 'string' || typeof s.name !== 'string' || !s.headers || !['ok', 'warn', 'error'].includes(s.level)) return '格式不符：站點資料不完整。';
    }
    return null;
  }
  function safeUrl(u) {
    try { const x = new URL(u); return x.protocol === 'https:' ? x.href : null; } catch { return null; }
  }

  function renderOverview(d) {
    const s = d.summary;
    const items = [
      ['總站數', s.total, ''],
      ['正常', s.ok, 'ok'],
      ['提醒／退化', s.warn, 'warn'],
      ['異常', s.error, 'error'],
      ['平均回應時間', (s.avgResponseMs ?? '—') + ' ms', ''],
      ['警報數', s.alerts, s.alerts ? 'warn' : 'ok'],
    ];
    const box = $('overview');
    box.replaceChildren(...items.map(([label, value, cls]) => el('div', { class: 'card ' + cls }, [
      el('div', { class: 'label', text: label }),
      el('div', { class: 'value', text: String(value) }),
    ])));
    $('generated-at').textContent = '產生時間：' + taipei(d.generatedAt) + '｜比較基準：' + (d.previousGeneratedAt ? taipei(d.previousGeneratedAt) : '無前一次紀錄');
  }

  function renderAlerts(d) {
    const ul = $('alerts');
    if (!d.alerts.length) {
      ul.replaceChildren(el('li', { class: 'none', text: '目前沒有異常或退化。' }));
      return;
    }
    ul.replaceChildren(...d.alerts.map((a) => el('li', { class: a.severity }, [
      el('span', { class: 'badge ' + a.severity, text: a.severity === 'error' ? '異常' : '提醒' }),
      el('strong', { text: a.name }),
      document.createTextNode('：' + a.message),
    ])));
  }

  function fillCategories(d) {
    const sel = $('category-filter');
    const cats = [...new Set(d.sites.map((s) => s.category).filter(Boolean))];
    const current = state.category;
    sel.replaceChildren(el('option', { value: 'all', text: '全部分類' }), ...cats.map((c) => el('option', { value: c, text: c })));
    sel.value = cats.includes(current) ? current : 'all';
    state.category = sel.value;
  }

  function lamp(label, on, note) {
    return el('span', { text: (on ? '🟢 ' : '🔴 ') + label + (note ? '（' + note + '）' : ''), title: label + (on ? '：有' : '：沒有') });
  }

  function svgEl(tag, attrs, text) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs || {})) node.setAttribute(key, String(value));
    if (text != null) node.textContent = text;
    return node;
  }

  function chart(rows, siteMode) {
    const values = rows.map((r) => r.value);
    const layout = window.HealthTrend.calculate(values);
    const svg = svgEl('svg', { viewBox: '0 0 ' + layout.width + ' ' + layout.height, role: 'img', 'aria-label': siteMode ? '各日回應時間與狀態走勢' : '各日平均回應時間與警報次數走勢', class: 'trend-chart' });
    svg.append(svgEl('line', { x1: layout.padding, y1: layout.height - layout.padding, x2: layout.width - layout.padding, y2: layout.height - layout.padding, class: 'trend-axis' }));
    let last = null;
    layout.points.forEach((point, i) => {
      if (!point) { last = null; return; }
      if (last) svg.append(svgEl('line', { x1: last.x, y1: last.y, x2: point.x, y2: point.y, class: 'trend-line' }));
      svg.append(svgEl('circle', { cx: point.x, cy: point.y, r: 5, class: siteMode ? 'trend-point ' + rows[i].level : 'trend-point' }));
      if (rows.length <= 2) svg.append(svgEl('text', { x: point.x, y: Math.max(16, point.y - 12), 'text-anchor': 'middle', class: 'trend-label' }, point.value + ' ms'));
      last = point;
    });
    if (!siteMode) {
      const alerts = window.HealthTrend.calculate(rows.map((r) => r.alerts));
      let prev = null;
      alerts.points.forEach((point) => {
        if (!point) { prev = null; return; }
        if (prev) svg.append(svgEl('line', { x1: prev.x, y1: prev.y, x2: point.x, y2: point.y, class: 'trend-alert-line' }));
        svg.append(svgEl('circle', { cx: point.x, cy: point.y, r: 3.5, class: 'trend-alert-point' }));
        prev = point;
      });
    }
    // 日期刻度：天數少時逐日標示，天數多時只標首、中、末三天，避免手機上文字重疊。
    const labelIdx = rows.length <= 7 ? rows.map((_, i) => i) : [0, Math.floor((rows.length - 1) / 2), rows.length - 1];
    for (const i of new Set(labelIdx)) {
      const x = rows.length === 1 ? layout.width / 2 : layout.padding + i * (layout.width - 2 * layout.padding) / (rows.length - 1);
      const anchor = rows.length === 1 ? 'middle' : i === 0 ? 'start' : i === rows.length - 1 ? 'end' : 'middle';
      svg.append(svgEl('text', { x, y: layout.height - 8, 'text-anchor': anchor, class: 'trend-date' }, rows[i].date.slice(5).replace('-', '/')));
    }
    if (!siteMode && rows.length <= 2) {
      rows.forEach((r, i) => {
        const x = rows.length === 1 ? layout.width / 2 : layout.padding + i * (layout.width - 2 * layout.padding) / (rows.length - 1);
        svg.append(svgEl('text', { x, y: layout.height - layout.padding - 8, 'text-anchor': 'middle', class: 'trend-alert-label' }, '警報 ' + r.alerts));
      });
    }
    const summary = el('ul', { class: 'visually-hidden' }, rows.map((r) => el('li', { text: r.date + '：回應時間 ' + (r.value == null ? '無資料' : r.value + ' ms') + (siteMode ? '，狀態 ' + LEVEL[r.level] : '，警報 ' + r.alerts + ' 次') })));
    const note = rows.length <= 2 ? '目前只有 ' + rows.length + ' 天紀錄。' : rows[0].date + ' 至 ' + rows.at(-1).date;
    return el('div', null, [el('p', { class: 'meta', text: note + (siteMode ? ' 圓點顏色表示狀態：綠色正常、黃色提醒、粉紅色異常。' : ' 綠線：平均回應時間；黃線：警報次數（各自依最大值縮放）。') }), svg, summary]);
  }

  function renderHistory() {
    const rows = state.history.map((s) => ({ date: s.date, value: s.summary.avgResponseMs, alerts: s.summary.alerts }));
    $('trend-overview').replaceChildren(rows.length ? chart(rows, false) : el('p', { class: 'meta', text: '尚無歷史紀錄。' }));
    renderSites();
  }

  async function fetchHistory() {
    try {
      const response = await fetch('./history.json', { cache: 'no-store' });
      if (!response.ok) throw new Error('history');
      const data = await response.json();
      if (!data || data.schemaVersion !== 1 || !Array.isArray(data.snapshots) || !data.snapshots.every((s) => s && typeof s.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.date) && s.summary && (s.summary.avgResponseMs === null || (Number.isFinite(s.summary.avgResponseMs) && s.summary.avgResponseMs >= 0)) && Number.isInteger(s.summary.alerts) && s.summary.alerts >= 0 && s.sites && typeof s.sites === 'object' && !Array.isArray(s.sites) && Object.values(s.sites).every((v) => v && ['ok', 'warn', 'error'].includes(v.level) && (v.responseMs === null || (Number.isFinite(v.responseMs) && v.responseMs >= 0))))) throw new Error('history');
      state.history = [...data.snapshots].sort((a, b) => a.date.localeCompare(b.date));
    } catch { state.history = []; }
    renderHistory();
  }

  function renderSites() {
    const d = state.data;
    if (!d) return;
    const q = state.query.trim().toLowerCase();
    const order = { error: 0, warn: 1, ok: 2 };
    const list = d.sites
      .filter((s) => state.level === 'all' || s.level === state.level)
      .filter((s) => state.category === 'all' || s.category === state.category)
      .filter((s) => !q || s.name.toLowerCase().includes(q) || String(s.url).toLowerCase().includes(q) || s.id.toLowerCase().includes(q))
      .sort((a, b) => order[a.level] - order[b.level]);
    $('result-count').textContent = '顯示 ' + list.length + ' / ' + d.sites.length + ' 站';
    const cards = list.map((s) => {
      const href = safeUrl(s.url);
      const title = href ? el('a', { href, target: '_blank', rel: 'noopener noreferrer', text: s.name }) : el('span', { text: s.name });
      const head = el('h3', null, [el('span', { class: 'badge ' + s.level, text: LEVEL[s.level] }), title]);
      const kv = el('dl', { class: 'kv' }, [
        el('dt', { text: 'HTTP' }), el('dd', { text: s.status == null ? '—' : String(s.status) }),
        el('dt', { text: '回應時間' }), el('dd', { text: s.responseMs == null ? '—' : s.responseMs + ' ms' + (s.previous && s.previous.responseMs != null ? '（前次 ' + s.previous.responseMs + ' ms）' : '') }),
        el('dt', { text: 'Service Worker' }), el('dd', { text: s.serviceWorker && s.serviceWorker.present ? '有' + (s.serviceWorker.version ? '，版本 ' + s.serviceWorker.version : '') : '無' }),
        el('dt', { text: '回滾 ID' }), el('dd', { text: s.rollback && s.rollback.deploymentId ? s.rollback.deploymentId : '—' }),
      ]);
      const lamps = el('div', { class: 'lamps', 'aria-label': '安全標頭' }, HEADERS.map(([key, label]) => {
        const headerOn = Boolean(s.headers[key]);
        if (key === 'content-security-policy' && !headerOn && s.metaCsp) return lamp(label, true, 'meta');
        return lamp(label, headerOn);
      }));
      const panel = el('div', { class: 'site-trend' });
      const button = el('button', { type: 'button', 'aria-expanded': String(state.expanded.has(s.id)), text: '近 30 天走勢' });
      const showTrend = () => {
        const open = state.expanded.has(s.id);
        button.setAttribute('aria-expanded', String(open));
        panel.hidden = !open;
        if (open) {
          const rows = state.history.filter((snap) => Object.hasOwn(snap.sites, s.id)).map((snap) => ({ date: snap.date, value: snap.sites[s.id].responseMs, level: snap.sites[s.id].level }));
          panel.replaceChildren(el('p', { text: '最新回滾 ID：' + (s.rollback && s.rollback.deploymentId ? s.rollback.deploymentId : '—') }), lamps.cloneNode(true), rows.length ? chart(rows, true) : el('p', { class: 'meta', text: '此站尚無歷史紀錄。' }));
        }
      };
      button.addEventListener('click', () => { if (state.expanded.has(s.id)) state.expanded.delete(s.id); else state.expanded.add(s.id); showTrend(); });
      showTrend();
      const children = [head, el('div', { class: 'sub', text: (s.category || '') + (s.hosting ? '｜' + s.hosting : '') }), kv, lamps, button, panel];
      const issues = Array.isArray(s.issues) ? s.issues : [];
      if (issues.length) children.push(el('ul', { class: 'issues' }, issues.map((i) => el('li', { class: i.severity, text: i.message }))));
      return el('article', { class: 'site ' + s.level }, children);
    });
    if (!cards.length) cards.push(el('p', { class: 'meta', text: '沒有符合條件的站點。' }));
    $('site-list').replaceChildren(...cards);
  }

  function render(data) {
    state.data = data;
    renderOverview(data);
    renderAlerts(data);
    fillCategories(data);
    renderSites();
  }

  function loadData(data, source) {
    const err = validate(data);
    if (err) { setMessage('無法顯示' + source + '：' + err, true); return; }
    render(data);
    setMessage('已載入' + source + '，共 ' + data.sites.length + ' 站。');
  }

  async function fetchStatus() {
    setMessage('正在載入巡檢結果…');
    try {
      const res = await fetch('./status.json', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      loadData(await res.json(), ' status.json');
    } catch (e) {
      setMessage('無法自動載入 status.json（' + (e && e.message ? e.message : '錯誤') + '）。可以用「載入 status.json 檔案」手動選擇檔案。', true);
    }
  }

  $('reload-btn').addEventListener('click', () => { fetchStatus(); fetchHistory(); });
  $('file-input').addEventListener('change', (ev) => {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try { loadData(JSON.parse(String(reader.result)), '檔案 ' + file.name); }
      catch { setMessage('無法顯示檔案 ' + file.name + '：不是合法的 JSON。', true); }
    };
    reader.onerror = () => setMessage('讀取檔案失敗。', true);
    reader.readAsText(file);
    ev.target.value = '';
  });
  document.querySelectorAll('.level-filters button').forEach((b) => b.addEventListener('click', () => {
    state.level = b.dataset.level;
    document.querySelectorAll('.level-filters button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    renderSites();
  }));
  $('category-filter').addEventListener('change', (e) => { state.category = e.target.value; renderSites(); });
  $('search-input').addEventListener('input', (e) => { state.query = e.target.value; renderSites(); });

  fetchStatus();
  fetchHistory();
})();
