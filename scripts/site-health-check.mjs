#!/usr/bin/env node
// 全站健康巡檢：並發檢查 HTTP 狀態、回應時間、安全標頭、Service Worker，並與前一次紀錄比較產生退化警報。
// 零額外依賴，Node.js 18+（使用內建 fetch）。
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const SECURITY_HEADERS = [
  'content-security-policy',
  'x-frame-options',
  'x-content-type-options',
  'referrer-policy',
];

export const HEADER_LABELS = {
  'content-security-policy': 'CSP',
  'x-frame-options': 'X-Frame-Options',
  'x-content-type-options': 'X-Content-Type-Options',
  'referrer-policy': 'Referrer-Policy',
};

export const FORBIDDEN_MARKERS = [
  'recovery-transcript',
  'tc-numbers-signup',
  'forms-app',
  'taichung-church-reports',
];

const DEFAULTS = { timeoutMs: 15000, slowMs: 3000, regressionFactor: 2, regressionMinDeltaMs: 500 };

// ---------- 設定驗證 ----------
export function validateSites(config) {
  const errors = [];
  if (!config || typeof config !== 'object') return ['sites.json 不是物件'];
  if (!Array.isArray(config.sites)) return ['sites.json 缺少 sites 陣列'];
  if (config.sites.length < 35) errors.push('站點數量少於 35：' + config.sites.length);
  const ids = new Set();
  for (const s of config.sites) {
    const tag = s && s.id ? s.id : '(無 id)';
    if (!s || typeof s !== 'object') { errors.push('站點項目格式錯誤'); continue; }
    if (!s.id || typeof s.id !== 'string') errors.push(tag + '：缺少 id');
    if (ids.has(s.id)) errors.push(tag + '：id 重複');
    ids.add(s.id);
    if (!s.name) errors.push(tag + '：缺少站名');
    if (typeof s.url !== 'string' || !s.url.startsWith('https://')) errors.push(tag + '：網址必須是 https');
    if (!s.category) errors.push(tag + '：缺少分類');
    const hay = (String(s.id) + ' ' + String(s.url) + ' ' + String(s.repo || '')).toLowerCase();
    for (const m of FORBIDDEN_MARKERS) if (hay.includes(m)) errors.push(tag + '：包含禁區站點');
    if (!s.expect || typeof s.expect !== 'object') errors.push(tag + '：缺少 expect');
    else if (!Array.isArray(s.expect.headers)) errors.push(tag + '：expect.headers 必須是陣列');
    else for (const h of s.expect.headers) if (!SECURITY_HEADERS.includes(h)) errors.push(tag + '：未知的標頭 ' + h);
  }
  return errors;
}

// ---------- 標頭檢查 ----------
export function readSecurityHeaders(headers) {
  const out = {};
  for (const h of SECURITY_HEADERS) {
    const v = headers && typeof headers.get === 'function' ? headers.get(h) : headers ? headers[h] : null;
    out[h] = v ? String(v) : null;
  }
  return out;
}

export function hasMetaCsp(html) {
  return /<meta[^>]+http-equiv\s*=\s*["']?content-security-policy["']?/i.test(html || '');
}

// 回傳 issues：預期標頭缺少為 error；未列入預期的 CSP／XFO 缺少只列為 info 提醒。
export function evaluateHeaders(site, headerValues, metaCsp) {
  const issues = [];
  const expect = site.expect || {};
  const expected = Array.isArray(expect.headers) ? expect.headers : [];
  const present = {};
  for (const h of SECURITY_HEADERS) present[h] = Boolean(headerValues && headerValues[h]);
  const cspOk = present['content-security-policy'] || (expect.allowMetaCsp && metaCsp);
  for (const h of expected) {
    const ok = h === 'content-security-policy' ? cspOk : present[h];
    if (!ok) issues.push({ severity: 'error', type: 'missing_header', message: '缺少預期的安全標頭 ' + HEADER_LABELS[h] });
  }
  if (expect.allowMetaCsp && !present['content-security-policy'] && !metaCsp) {
    issues.push({ severity: 'error', type: 'missing_header', message: '缺少 CSP（回應標頭與頁面 meta 都沒有）' });
  }
  for (const h of ['content-security-policy', 'x-frame-options']) {
    if (!expected.includes(h) && !present[h] && !(h === 'content-security-policy' && expect.allowMetaCsp)) {
      issues.push({ severity: 'info', type: 'header_notice', message: '尚未設定 ' + HEADER_LABELS[h] + '（此站未列入本輪優化，列為提醒）' });
    }
  }
  return issues;
}

// ---------- Service Worker ----------
export function extractSwVersion(text) {
  if (!text) return null;
  const src = String(text);
  const bad = new Set(['reload', 'no-cache', 'no-store', 'force-cache', 'default', 'same-origin']);
  const ok = (v) => v && !bad.has(v.toLowerCase()) && /\d/.test(v);
  const patterns = [
    // const V = 'tongsheng-1.1.0'、const VER = '0.14.1'、const SHELL='lsm-v277'
    /\b(?:const|let|var)\s+(?:V|VER|VERSION|CACHE|CACHE_NAME|CACHE_VERSION|SW_VERSION|APP_VERSION|SHELL)\s*=\s*['"\x60]([^'"\x60\n]{1,60})['"\x60]/,
    /(?:CACHE(?:_NAME|_VERSION)?|VERSION|SW_VERSION|APP_VERSION)\s*[:=]\s*['"\x60]([^'"\x60\n]{1,60})['"\x60]/i,
    // 以內容雜湊命名的快取
    /\bcacheName\s*=\s*[^;\n]*?['"\x60]([0-9a-f]{8,64})['"\x60]/,
    // Workbox 預先快取的 index.html revision
    /url:\s*["'](?:\.\/)?index\.html["']\s*,\s*revision:\s*["']([0-9a-f]{6,64})["']/,
    /['"\x60]([a-z0-9_-]*v\d+(?:\.\d+){0,3}[a-z0-9_.-]*)['"\x60]/i,
    /\?v=([\w.-]{1,40})/,
  ];
  for (const p of patterns) {
    const re = new RegExp(p.source, p.flags + 'g');
    let m;
    while ((m = re.exec(src))) {
      const v = m[1].trim();
      if (ok(v)) return v.length > 16 && /^[0-9a-f]+$/.test(v) ? v.slice(0, 12) : v;
    }
  }
  return null;
}

export function findRegisteredSw(html) {
  const m = String(html || '').match(/serviceWorker\s*\.\s*register\(\s*['"\x60]([^'"\x60?#]+)/);
  return m ? m[1] : null;
}

function looksLikeJs(contentType, body) {
  if (/javascript|ecmascript/i.test(contentType || '')) return true;
  const head = String(body || '').slice(0, 300).toLowerCase();
  if (head.includes('<!doctype') || head.includes('<html')) return false;
  return /addEventListener|caches|self\./.test(body || '');
}

// ---------- 退化判定 ----------
export function detectRegression(current, previous, defaults = DEFAULTS) {
  const issues = [];
  if (!previous) return issues;
  const d = { ...DEFAULTS, ...defaults };
  if (typeof current.responseMs === 'number' && typeof previous.responseMs === 'number' && previous.responseMs > 0) {
    if (current.responseMs > previous.responseMs * d.regressionFactor && current.responseMs - previous.responseMs >= d.regressionMinDeltaMs) {
      issues.push({
        severity: 'warn', type: 'latency_regression',
        message: '回應時間由 ' + previous.responseMs + ' ms 增加到 ' + current.responseMs + ' ms',
      });
    }
  }
  if (previous.status === 200 && current.status !== 200 && current.status != null) {
    // HTTP 非 200 已由狀態檢查列為異常，這裏不重複。
  }
  for (const h of SECURITY_HEADERS) {
    const before = previous.headers && previous.headers[h];
    const now = current.headers && current.headers[h];
    const beforeOk = before === true || (h === 'content-security-policy' && previous.metaCsp === true);
    const nowOk = now === true || (h === 'content-security-policy' && current.metaCsp === true);
    if (beforeOk && !nowOk) {
      issues.push({ severity: 'warn', type: 'header_lost', message: '前次有的安全標頭 ' + HEADER_LABELS[h] + ' 這次遺失' });
    }
  }
  if (previous.serviceWorker && previous.serviceWorker.present && current.serviceWorker && !current.serviceWorker.present) {
    issues.push({ severity: 'warn', type: 'sw_missing', message: '前次存在的 Service Worker 這次找不到' });
  }
  const pv = previous.serviceWorker && previous.serviceWorker.version;
  const cv = current.serviceWorker && current.serviceWorker.version;
  if (pv && cv && pv !== cv) {
    issues.push({ severity: 'info', type: 'sw_version_changed', message: 'Service Worker 版本由 ' + pv + ' 變為 ' + cv });
  }
  return issues;
}

export function classifySite(site, result, previous, defaults = DEFAULTS) {
  const d = { ...DEFAULTS, ...defaults };
  const issues = [];
  const expectedStatus = (site.expect && site.expect.status) || 200;
  if (result.error) {
    issues.push({ severity: 'error', type: 'request_failed', message: '請求失敗：' + result.error });
  } else if (result.status !== expectedStatus) {
    issues.push({ severity: 'error', type: 'http_status', message: 'HTTP 狀態碼為 ' + result.status + '，預期 ' + expectedStatus });
  }
  if (!result.error) issues.push(...evaluateHeaders(site, result.headerValues, result.metaCsp));
  if (!result.error && typeof result.responseMs === 'number' && result.responseMs > d.slowMs) {
    issues.push({ severity: 'warn', type: 'slow', message: '回應時間 ' + result.responseMs + ' ms，超過 ' + d.slowMs + ' ms' });
  }
  if (!result.error) issues.push(...detectRegression(result, previous, d));
  // 同一標頭若已列為缺少預期標頭，就不再重複列遺失。
  const missing = new Set(issues.filter((i) => i.type === 'missing_header').map((i) => i.message.replace('缺少預期的安全標頭 ', '')));
  const deduped = issues.filter((i) => !(i.type === 'header_lost' && [...missing].some((m) => i.message.includes(m))));
  let level = 'ok';
  if (deduped.some((i) => i.severity === 'error')) level = 'error';
  else if (deduped.some((i) => i.severity === 'warn')) level = 'warn';
  return { level, issues: deduped };
}

// ---------- status.json 驗證 ----------
export function validateStatus(status) {
  const errors = [];
  if (!status || typeof status !== 'object') return ['status.json 不是物件'];
  if (status.schemaVersion !== 1) errors.push('schemaVersion 必須為 1');
  if (typeof status.generatedAt !== 'string' || Number.isNaN(Date.parse(status.generatedAt))) errors.push('generatedAt 不是合法時間');
  const sum = status.summary;
  if (!sum || typeof sum !== 'object') errors.push('缺少 summary');
  else for (const k of ['total', 'ok', 'warn', 'error', 'alerts']) if (!Number.isInteger(sum[k]) || sum[k] < 0) errors.push('summary.' + k + ' 必須是非負整數');
  if (!Array.isArray(status.alerts)) errors.push('alerts 必須是陣列');
  else for (const a of status.alerts) {
    if (!a.siteId || !['error', 'warn'].includes(a.severity) || !a.type || !a.message) errors.push('alerts 項目格式錯誤');
  }
  if (!Array.isArray(status.sites)) errors.push('sites 必須是陣列');
  else {
    for (const s of status.sites) {
      const tag = s && s.id ? s.id : '(無 id)';
      if (!s.id || !s.name || !s.url) errors.push(tag + '：缺少 id／name／url');
      if (!['ok', 'warn', 'error'].includes(s.level)) errors.push(tag + '：level 不合法');
      if (!(s.status === null || Number.isInteger(s.status))) errors.push(tag + '：status 不合法');
      if (!(s.responseMs === null || typeof s.responseMs === 'number')) errors.push(tag + '：responseMs 不合法');
      if (!s.headers || SECURITY_HEADERS.some((h) => typeof s.headers[h] !== 'boolean')) errors.push(tag + '：headers 不完整');
      if (!s.serviceWorker || typeof s.serviceWorker.present !== 'boolean') errors.push(tag + '：serviceWorker 不完整');
      if (!Array.isArray(s.issues)) errors.push(tag + '：issues 必須是陣列');
    }
    if (sum && Number.isInteger(sum.total)) {
      if (sum.total !== status.sites.length) errors.push('summary.total 與 sites 數量不符');
      for (const lv of ['ok', 'warn', 'error']) {
        if (sum[lv] !== status.sites.filter((s) => s.level === lv).length) errors.push('summary.' + lv + ' 與實際數量不符');
      }
    }
  }
  return errors;
}

// ---------- 每日歷史 ----------
export function taipeiDate(iso) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

export function emptyHistory() {
  return { schemaVersion: 1, updatedAt: null, retentionDays: 30, snapshots: [] };
}

export function validateHistory(history) {
  const errors = [];
  if (!history || typeof history !== 'object' || Array.isArray(history)) return ['歷史資料不是物件'];
  if (history.schemaVersion !== 1 || !Number.isInteger(history.retentionDays) || history.retentionDays < 1 || !Array.isArray(history.snapshots)) return ['歷史資料格式錯誤'];
  if (!(history.updatedAt === null || (typeof history.updatedAt === 'string' && Number.isFinite(Date.parse(history.updatedAt))))) errors.push('updatedAt 不合法');
  const dates = new Set();
  for (const s of history.snapshots) {
    if (!s || typeof s !== 'object' || typeof s.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s.date) || !Number.isFinite(Date.parse(s.date)) || new Date(s.date).toISOString().slice(0, 10) !== s.date || typeof s.generatedAt !== 'string' || !Number.isFinite(Date.parse(s.generatedAt)) || taipeiDate(s.generatedAt) !== s.date || !s.summary || typeof s.summary !== 'object' || !s.sites || typeof s.sites !== 'object' || Array.isArray(s.sites)) { errors.push('快照格式錯誤'); continue; }
    if (dates.has(s.date)) errors.push('日期重複');
    dates.add(s.date);
    for (const k of ['total', 'ok', 'warn', 'error', 'alerts']) if (!Number.isInteger(s.summary[k]) || s.summary[k] < 0) errors.push('摘要格式錯誤');
    for (const k of ['avgResponseMs', 'medianResponseMs']) if (!(s.summary[k] === null || (Number.isFinite(s.summary[k]) && s.summary[k] >= 0))) errors.push('時間格式錯誤');
    for (const site of Object.values(s.sites)) if (!site || !['ok', 'warn', 'error'].includes(site.level) || !(site.responseMs === null || (Number.isFinite(site.responseMs) && site.responseMs >= 0)) || !Number.isInteger(site.alerts) || site.alerts < 0 || !(site.status === null || Number.isInteger(site.status))) errors.push('站點格式錯誤');
  }
  return errors;
}

export function normalizeHistory(raw) {
  return validateHistory(raw).length ? emptyHistory() : raw;
}

export async function readHistory(file) {
  try { return normalizeHistory(JSON.parse(await readFile(file, 'utf8'))); } catch { return emptyHistory(); }
}

export function snapshotFromStatus(status) {
  const keys = ['total', 'ok', 'warn', 'error', 'alerts', 'avgResponseMs', 'medianResponseMs'];
  return { date: taipeiDate(status.generatedAt), generatedAt: status.generatedAt,
    summary: Object.fromEntries(keys.map((k) => [k, status.summary[k] ?? null])),
    sites: Object.fromEntries(status.sites.map((s) => [s.id, { level: s.level, responseMs: s.responseMs, alerts: s.issues.filter((i) => i.severity !== 'info').length, status: s.status }])) };
}

export function updateHistory(history, status, { retentionDays = 30, maxSnapshots = 30 } = {}) {
  const snapshot = snapshotFromStatus(status);
  const byDate = new Map(normalizeHistory(history).snapshots.map((s) => [s.date, s]));
  const existing = byDate.get(snapshot.date);
  if (!existing || Date.parse(snapshot.generatedAt) >= Date.parse(existing.generatedAt)) byDate.set(snapshot.date, snapshot);
  const sorted = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted.at(-1).date;
  const cutoff = new Date(Date.parse(latest + 'T00:00:00Z') - (retentionDays - 1) * 86400000).toISOString().slice(0, 10);
  return { schemaVersion: 1, updatedAt: sorted.at(-1).generatedAt, retentionDays, snapshots: sorted.filter((s) => s.date >= cutoff).slice(-maxSnapshots) };
}

// ---------- 網路 ----------
async function fetchWithTimeout(url, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const start = performance.now();
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { 'user-agent': 'site-health-monitor/1.0 (+https://github.com/isaiahovercomer/ai-quota-dashboard-site)', 'cache-control': 'no-cache' },
    });
    const body = await res.text();
    return { res, body, ms: Math.round(performance.now() - start) };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchRetry(url, timeoutMs) {
  let lastErr;
  for (let i = 0; i < 2; i++) {
    try { return await fetchWithTimeout(url, timeoutMs); } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

function describeError(e) {
  if (!e) return '未知錯誤';
  if (e.name === 'AbortError') return '逾時';
  return String(e.cause && e.cause.code ? e.cause.code : e.message || e).slice(0, 120);
}

async function probeServiceWorker(site, html, baseUrl, timeoutMs) {
  const candidates = [];
  if (site.expect && site.expect.serviceWorker) candidates.push(site.expect.serviceWorker);
  const reg = findRegisteredSw(html);
  if (reg) candidates.push(reg);
  candidates.push('sw.js', 'service-worker.js');
  const seen = new Set();
  for (const c of candidates) {
    let target;
    try { target = new URL(c, baseUrl).href; } catch { continue; }
    if (seen.has(target)) continue;
    seen.add(target);
    try {
      const { res, body } = await fetchWithTimeout(target, timeoutMs);
      if (res.status === 200 && looksLikeJs(res.headers.get('content-type'), body)) {
        const rel = new URL(target).pathname;
        return { present: true, path: rel, version: extractSwVersion(body) };
      }
    } catch { /* 忽略，嘗試下一個 */ }
  }
  return { present: false, path: null, version: null };
}

export async function checkSite(site, defaults = DEFAULTS) {
  const timeoutMs = defaults.timeoutMs || DEFAULTS.timeoutMs;
  const checkedAt = new Date().toISOString();
  try {
    const { res, body, ms } = await fetchRetry(site.url, timeoutMs);
    const headerValues = readSecurityHeaders(res.headers);
    const metaCsp = hasMetaCsp(body);
    const finalUrl = res.url || site.url;
    const base = finalUrl.endsWith('/') ? finalUrl : finalUrl.replace(/[^/]*$/, '');
    const serviceWorker = res.status === 200 ? await probeServiceWorker(site, body, base, timeoutMs) : { present: false, path: null, version: null };
    const headers = {};
    for (const h of SECURITY_HEADERS) headers[h] = Boolean(headerValues[h]);
    return { status: res.status, responseMs: ms, finalUrl, headers, headerValues, metaCsp, serviceWorker, error: null, checkedAt };
  } catch (e) {
    return {
      status: null, responseMs: null, finalUrl: null,
      headers: Object.fromEntries(SECURITY_HEADERS.map((h) => [h, false])), headerValues: {}, metaCsp: false,
      serviceWorker: { present: false, path: null, version: null }, error: describeError(e), checkedAt,
    };
  }
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return out;
}

function median(nums) {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

export function buildStatus(config, results, previousStatus) {
  const defaults = { ...DEFAULTS, ...(config.defaults || {}) };
  const prevMap = new Map();
  if (previousStatus && Array.isArray(previousStatus.sites)) for (const p of previousStatus.sites) prevMap.set(p.id, p);
  const sites = config.sites.map((site, i) => {
    const r = results[i];
    const prev = prevMap.get(site.id) || null;
    const { level, issues } = classifySite(site, r, prev, defaults);
    return {
      id: site.id, name: site.name, url: site.url, category: site.category, hosting: site.hosting || null,
      repo: site.repo || null, optimized: Boolean(site.optimized), rollback: site.rollback || null,
      level, status: r.status, responseMs: r.responseMs, finalUrl: r.finalUrl,
      headers: r.headers, metaCsp: r.metaCsp, serviceWorker: r.serviceWorker,
      previous: prev ? { status: prev.status ?? null, responseMs: prev.responseMs ?? null, serviceWorkerVersion: prev.serviceWorker ? prev.serviceWorker.version ?? null : null } : null,
      issues, checkedAt: r.checkedAt,
    };
  });
  const alerts = [];
  for (const s of sites) for (const i of s.issues) if (i.severity !== 'info') alerts.push({ siteId: s.id, name: s.name, severity: i.severity, type: i.type, message: i.message });
  alerts.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1));
  const times = sites.map((s) => s.responseMs).filter((n) => typeof n === 'number');
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    previousGeneratedAt: previousStatus ? previousStatus.generatedAt || null : null,
    summary: {
      total: sites.length,
      ok: sites.filter((s) => s.level === 'ok').length,
      warn: sites.filter((s) => s.level === 'warn').length,
      error: sites.filter((s) => s.level === 'error').length,
      alerts: alerts.length,
      avgResponseMs: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
      medianResponseMs: median(times),
    },
    alerts,
    sites,
  };
}

export function taipeiTime(iso) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) + '（台北）';
}

const LEVEL_TEXT = { ok: '正常', warn: '提醒', error: '異常' };

export function buildSummaryMarkdown(status) {
  const s = status.summary;
  const lines = [];
  lines.push('# 全站健康巡檢摘要');
  lines.push('');
  lines.push('- 產生時間：' + taipeiTime(status.generatedAt));
  lines.push('- 比較基準：' + (status.previousGeneratedAt ? taipeiTime(status.previousGeneratedAt) : '無前一次紀錄'));
  lines.push('- 總站數：' + s.total + '｜正常 ' + s.ok + '｜提醒 ' + s.warn + '｜異常 ' + s.error + '｜警報 ' + s.alerts);
  lines.push('- 平均回應時間：' + (s.avgResponseMs ?? '—') + ' ms｜中位數：' + (s.medianResponseMs ?? '—') + ' ms');
  lines.push('');
  lines.push('## 異常與退化警報');
  lines.push('');
  if (!status.alerts.length) lines.push('目前沒有異常或退化。');
  else for (const a of status.alerts) lines.push('- [' + (a.severity === 'error' ? '異常' : '提醒') + '] ' + a.name + '：' + a.message);
  lines.push('');
  lines.push('## 各站狀態');
  lines.push('');
  lines.push('| 站名 | 分類 | HTTP | 回應時間 | CSP | XFO | nosniff | Referrer | SW 版本 | 回滾 ID | 判定 |');
  lines.push('|---|---|---:|---:|:-:|:-:|:-:|:-:|---|---|---|');
  const lamp = (v) => (v ? '🟢' : '🔴');
  for (const x of status.sites) {
    const csp = x.headers['content-security-policy'] || x.metaCsp;
    lines.push('| ' + x.name + ' | ' + x.category + ' | ' + (x.status ?? '—') + ' | ' + (x.responseMs ?? '—') + ' | ' + lamp(csp) + ' | ' + lamp(x.headers['x-frame-options']) + ' | ' + lamp(x.headers['x-content-type-options']) + ' | ' + lamp(x.headers['referrer-policy']) + ' | ' + (x.serviceWorker.present ? (x.serviceWorker.version || '有') : '無') + ' | ' + (x.rollback ? x.rollback.deploymentId : '—') + ' | ' + LEVEL_TEXT[x.level] + ' |');
  }
  lines.push('');
  return lines.join('\n');
}

function parseArgs(argv) {
  const opts = { sites: 'health/sites.json', previous: 'health/status.json', out: 'health/status.json', summary: 'health/summary.md', concurrency: 6, previousEnabled: true, history: 'health/history.json', historyEnabled: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--sites') opts.sites = argv[++i];
    else if (a === '--previous') opts.previous = argv[++i];
    else if (a === '--out') opts.out = argv[++i];
    else if (a === '--summary') opts.summary = argv[++i];
    else if (a === '--concurrency') opts.concurrency = Number(argv[++i]) || 6;
    else if (a === '--history') opts.history = argv[++i];
    else if (a === '--no-history') opts.historyEnabled = false;
    else if (a === '--no-previous') opts.previousEnabled = false;
  }
  return opts;
}

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  let config;
  try { config = await readJson(opts.sites); } catch (e) { console.error('無法讀取站點清單：' + e.message); return 2; }
  const errs = validateSites(config);
  if (errs.length) { console.error('站點清單有誤：\n- ' + errs.join('\n- ')); return 2; }
  let previous = null;
  if (opts.previousEnabled && existsSync(opts.previous)) {
    try {
      const p = await readJson(opts.previous);
      if (validateStatus(p).length === 0) previous = p;
      else console.error('前一次紀錄格式不符，略過比較。');
    } catch { console.error('前一次紀錄無法解析，略過比較。'); }
  }
  const history = opts.historyEnabled ? await readHistory(opts.history) : null;
  const defaults = { ...DEFAULTS, ...(config.defaults || {}) };
  const results = await mapLimit(config.sites, opts.concurrency, (site) => checkSite(site, defaults));
  const status = buildStatus(config, results, previous);
  const verrs = validateStatus(status);
  if (verrs.length) { console.error('產生的 status.json 格式有誤：\n- ' + verrs.join('\n- ')); return 2; }
  await mkdir(path.dirname(path.resolve(opts.out)), { recursive: true });
  await writeFile(opts.out, JSON.stringify(status, null, 2) + '\n');
  if (opts.historyEnabled) {
    await mkdir(path.dirname(path.resolve(opts.history)), { recursive: true });
    await writeFile(opts.history, JSON.stringify(updateHistory(history, status), null, 2) + '\n');
  }
  await mkdir(path.dirname(path.resolve(opts.summary)), { recursive: true });
  await writeFile(opts.summary, buildSummaryMarkdown(status));
  const s = status.summary;
  console.log('巡檢完成：共 ' + s.total + ' 站，正常 ' + s.ok + '，提醒 ' + s.warn + '，異常 ' + s.error + '，警報 ' + s.alerts + '。');
  for (const a of status.alerts) console.log('- [' + a.severity + '] ' + a.name + '：' + a.message);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().then((code) => { process.exitCode = code; }).catch((e) => { console.error(e); process.exitCode = 2; });
}
