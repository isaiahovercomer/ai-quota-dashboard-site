import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import {
  SECURITY_HEADERS, validateSites, evaluateHeaders, detectRegression, classifySite,
  validateStatus, extractSwVersion, findRegisteredSw, hasMetaCsp, buildSummaryMarkdown,
} from '../scripts/site-health-check.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const sitesConfig = JSON.parse(read('../health/sites.json'));

const optimized = { id: 'demo', name: '示範站', url: 'https://demo.pages.dev/', expect: { status: 200, headers: [...SECURITY_HEADERS], allowMetaCsp: false } };
const baseline = { id: 'base', name: '基準站', url: 'https://base.pages.dev/', expect: { status: 200, headers: ['x-content-type-options', 'referrer-policy'], allowMetaCsp: false } };
const allOn = { 'content-security-policy': 'x', 'x-frame-options': 'SAMEORIGIN', 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin' };
const bools = (v) => Object.fromEntries(SECURITY_HEADERS.map((h) => [h, Boolean(v[h])]));

function result(over = {}) {
  const hv = over.headerValues || allOn;
  return {
    status: 200, responseMs: 200, finalUrl: 'https://demo.pages.dev/', headerValues: hv, headers: bools(hv),
    metaCsp: false, serviceWorker: { present: true, path: '/sw.js', version: 'v1' }, error: null, ...over,
  };
}

test('sites.json：至少 35 站、https、無禁區、id 不重複', () => {
  assert.deepEqual(validateSites(sitesConfig), []);
  assert.ok(sitesConfig.sites.length >= 35);
  assert.equal(sitesConfig.sites.filter((s) => s.optimized).length, 32);
  for (const s of sitesConfig.sites) assert.ok(s.url.startsWith('https://'), s.id);
});

test('sites.json 驗證會抓出重複 id、非 https 與禁區', () => {
  const bad = { sites: [...sitesConfig.sites, { ...sitesConfig.sites[0] }, { id: 'x', name: 'x', url: 'http://x/', category: 'c', expect: { headers: [] } }, { id: 'recovery-transcript', name: 'y', url: 'https://recovery-transcript.pages.dev/', category: 'c', expect: { headers: [] } }] };
  const errs = validateSites(bad);
  assert.ok(errs.some((e) => e.includes('重複')));
  assert.ok(errs.some((e) => e.includes('https')));
  assert.ok(errs.some((e) => e.includes('禁區')));
});

test('標頭檢查：預期標頭缺少為異常', () => {
  const issues = evaluateHeaders(optimized, { ...allOn, 'x-frame-options': null }, false);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].severity, 'error');
  assert.equal(issues[0].type, 'missing_header');
});

test('標頭檢查：meta CSP 可替代 CSP', () => {
  const gh = { ...optimized, expect: { status: 200, headers: [], allowMetaCsp: true } };
  const none = { 'content-security-policy': null, 'x-frame-options': null, 'x-content-type-options': null, 'referrer-policy': null };
  assert.deepEqual(evaluateHeaders(gh, none, true).filter((i) => i.severity === 'error'), []);
  const missing = evaluateHeaders(gh, none, false).filter((i) => i.severity === 'error');
  assert.equal(missing.length, 1);
  assert.ok(hasMetaCsp('<meta http-equiv="Content-Security-Policy" content="default-src \'self\'">'));
  assert.ok(!hasMetaCsp('<meta name="viewport" content="width=device-width">'));
});

test('標頭檢查：基準站缺 CSP 只列為提醒', () => {
  const issues = evaluateHeaders(baseline, { ...allOn, 'content-security-policy': null, 'x-frame-options': null }, false);
  assert.equal(issues.length, 2);
  assert.ok(issues.every((i) => i.severity === 'info'));
});

test('退化判定：回應時間暴增', () => {
  const prev = { status: 200, responseMs: 200, headers: bools(allOn), serviceWorker: { present: true, version: 'v1' } };
  const issues = detectRegression(result({ responseMs: 900 }), prev, {});
  assert.ok(issues.some((i) => i.type === 'latency_regression' && i.severity === 'warn'));
  const small = detectRegression(result({ responseMs: 450 }), prev, {});
  assert.ok(!small.some((i) => i.type === 'latency_regression'));
  const tiny = detectRegression(result({ responseMs: 300 }), { ...prev, responseMs: 100 }, {});
  assert.ok(!tiny.some((i) => i.type === 'latency_regression'), '差距小於 500 ms 不算退化');
});

test('退化判定：HTTP 非 200 為異常', () => {
  const { level, issues } = classifySite(optimized, result({ status: 503 }), null, {});
  assert.equal(level, 'error');
  assert.ok(issues.some((i) => i.type === 'http_status'));
  const failed = classifySite(optimized, result({ status: null, error: '逾時' }), null, {});
  assert.equal(failed.level, 'error');
  assert.ok(failed.issues.some((i) => i.type === 'request_failed'));
});

test('退化判定：前次有的標頭遺失', () => {
  const prev = { status: 200, responseMs: 200, headers: bools(allOn), metaCsp: false, serviceWorker: { present: true, version: 'v1' } };
  const hv = { ...allOn, 'content-security-policy': null };
  const issues = detectRegression(result({ headerValues: hv }), prev, {});
  assert.ok(issues.some((i) => i.type === 'header_lost'));
  const { level } = classifySite(baseline, result({ headerValues: hv }), prev, {});
  assert.equal(level, 'warn');
});

test('退化判定：Service Worker 消失為提醒，版本改變只是資訊', () => {
  const prev = { status: 200, responseMs: 200, headers: bools(allOn), serviceWorker: { present: true, version: 'v1' } };
  const gone = classifySite(optimized, result({ serviceWorker: { present: false, path: null, version: null } }), prev, {});
  assert.equal(gone.level, 'warn');
  assert.ok(gone.issues.some((i) => i.type === 'sw_missing'));
  const changed = classifySite(optimized, result({ serviceWorker: { present: true, path: '/sw.js', version: 'v2' } }), prev, {});
  assert.equal(changed.level, 'ok');
  assert.ok(changed.issues.some((i) => i.type === 'sw_version_changed' && i.severity === 'info'));
});

test('回應過慢列為提醒', () => {
  const { level, issues } = classifySite(optimized, result({ responseMs: 3500 }), null, {});
  assert.equal(level, 'warn');
  assert.ok(issues.some((i) => i.type === 'slow'));
});

test('Service Worker 版本擷取', () => {
  assert.equal(extractSwVersion("const V = 'tongsheng-1.1.0';\nnew Request(url, { cache: 'reload' })"), 'tongsheng-1.1.0');
  assert.equal(extractSwVersion("const VER = '0.14.1';"), '0.14.1');
  assert.equal(extractSwVersion("const CACHE_NAME = 'bq-v435';"), 'bq-v435');
  assert.equal(extractSwVersion("const SHELL='lsm-v277', INDEX='lsm-index-276';"), 'lsm-v277');
  assert.equal(extractSwVersion("const cacheName = prefix + '255bf191333cd6fab03e';"), '255bf191333c');
  assert.equal(extractSwVersion('precacheAndRoute([{url:"index.html",revision:"97bddcad929b0e2b27620b66cb3e8714"}])'), '97bddcad929b');
  assert.equal(extractSwVersion("fetch(e.request, { cache: 'reload' })"), null);
  assert.equal(findRegisteredSw("<script>navigator.serviceWorker.register('./sw.js?v=2')</script>"), './sw.js');
});

test('status.json schema 驗證', () => {
  const p = new URL('../health/status.json', import.meta.url);
  assert.ok(existsSync(p), 'health/status.json 應存在');
  const status = JSON.parse(readFileSync(p, 'utf8'));
  assert.deepEqual(validateStatus(status), []);
  assert.equal(status.sites.length, sitesConfig.sites.length);
  const broken = structuredClone(status);
  broken.sites[0].level = 'bad';
  broken.summary.total = 1;
  const errs = validateStatus(broken);
  assert.ok(errs.some((e) => e.includes('level')));
  assert.ok(errs.some((e) => e.includes('total')));
  assert.ok(validateStatus({}).length > 0);
  const md = buildSummaryMarkdown(status);
  assert.ok(md.includes('全站健康巡檢摘要'));
  assert.ok(md.includes('台北'));
});

test('儀表板不使用 innerHTML，也不載入外部資源', () => {
  const js = read('../health/dashboard.js');
  const html = read('../health/index.html');
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/.test(js));
  assert.ok(!/(src|href)=["']https?:\/\//.test(html));
  assert.ok(!/\son[a-z]+=/i.test(html), '不使用 inline 事件處理器');
  assert.ok(html.includes('lang="zh-Hant"'));
  assert.match(html, /src="trend\.js"/);
});

test('文字遵守台灣福音書房用字', () => {
  for (const f of ['../health/index.html', '../health/dashboard.js', '../health/trend.js', '../health/history.json', '../health/README.md', '../scripts/site-health-check.mjs', '../health/sites.json']) {
    const text = read(f);
    assert.ok(!text.includes('\u88e1'), f + ' 含有「裡」');
    assert.ok(!text.includes('\u4ec0\u9ebc'), f + ' 含有「什麼」');
  }
});

test('排程只在 main 的指定事件提交巡檢結果', () => {
  const wf = read('../.github/workflows/site-health-monitor.yml');
  assert.match(wf, /schedule:/);
  assert.match(wf, /workflow_dispatch/);
  assert.match(wf, /contents:\s*write/);
  assert.match(wf, /GITHUB_STEP_SUMMARY/);
  assert.match(wf, /\[skip ci\]/);
  assert.match(wf, /github\.ref == 'refs\/heads\/main'/);
  assert.match(wf, /github\.event_name == 'schedule'/);
  assert.match(wf, /github\.event_name == 'workflow_dispatch'/);
  assert.doesNotMatch(wf, /(?:upload|download)-artifact|git push[^\n]*(?:--force|-f\b)/);
});
