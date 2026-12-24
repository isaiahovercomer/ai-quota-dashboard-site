// 選用的瀏覽器檢查：舊版（git HEAD 或 OLD_REF）→ 新版（工作目錄）升級，再檢查離線。
// 本機伺服器會依 _headers 送出 Cache-Control，模擬 Cloudflare Pages。
// 執行：node tests/sw-upgrade.check.mjs（需 Playwright 與 Chrome，可用 PLAYWRIGHT、CHROME、OLD_REF 環境變數指定）
import http from 'node:http';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT || '/workspace/lc-integ/hub/node_modules/playwright');
const OLD_REF = process.env.OLD_REF || 'HEAD';
const root = new URL('..', import.meta.url);

let ver = 'old';
const log = [];
const read = (p) => (ver === 'old' ? execFileSync('git', ['show', `${OLD_REF}:${p}`], { cwd: root }) : readFileSync(new URL(p, root)));

function cacheControl(path) {
  const rules = [];
  for (const l of read('_headers').toString().split(/\r?\n/)) {
    if (!l.trim()) continue;
    if (!/^\s/.test(l)) rules.push({ p: l.trim(), v: [] });
    else rules.at(-1).v.push(l.split(':').slice(1).join(':').trim());
  }
  const re = (p) => new RegExp('^' + p.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
  return rules.filter((r) => re(r.p).test(path)).flatMap((r) => r.v).join(', ');
}

const types = { html: 'text/html; charset=utf-8', js: 'text/javascript', webmanifest: 'application/manifest+json', png: 'image/png', webp: 'image/webp', css: 'text/css' };
const srv = http.createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  if (path === '/app') { res.writeHead(308, { Location: '/app/' }); return res.end(); }
  const f = (path.endsWith('/') ? path + 'index.html' : path).slice(1);
  let body;
  try { body = read(f); } catch { res.writeHead(404); return res.end(); }
  log.push(path);
  res.writeHead(200, { 'Content-Type': types[f.split('.').pop()] || 'application/octet-stream', 'Cache-Control': cacheControl(path) });
  res.end(body);
}).listen(0);
const base = `http://localhost:${srv.address().port}`;

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext();
const page = await ctx.newPage();
const version = () => page.evaluate(() => (document.body.innerText.match(/v\d+\.\d+\.\d+/) || [''])[0]);
const keys = () => page.evaluate(() => caches.keys());
const newVersion = readFileSync(new URL('app/index.html', root), 'utf8').match(/v\d+\.\d+\.\d+/)[0];
const newCache = readFileSync(new URL('app/sw.js', root), 'utf8').match(/const CACHE = '([^']+)'/)[1];

try {
  // 1) 舊版：裝好 Service Worker，並讓頁面受其控制
  await page.goto(base + '/app/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForTimeout(500);
  const oldVersion = await version();
  console.log('舊版', oldVersion, await keys());

  // 2) 部署新版後使用者重新整理：新 SW 安裝、啟用並把頁面重新載入成新版
  ver = 'new';
  log.length = 0;
  await page.reload();
  for (let i = 0; ; i++) {
    const ks = await keys().catch(() => []);
    if (ks.length === 1 && ks[0] === newCache) break;
    assert.ok(i < 60, `等不到 ${newCache}：${ks}`);
    await page.waitForTimeout(250);
  }
  await page.waitForFunction((v) => document.body.innerText.includes(v), newVersion, { timeout: 15000 });
  console.log('升級後', await version(), await keys());
  console.log('新版期間的網路請求', log.join(' '));
  assert.equal(await version(), newVersion);
  const shellHasNew = await page.evaluate(async ([k, v]) => {
    const c = await caches.open(k);
    const r = await c.match('index.html');
    return !!r && (await r.text()).includes(v);
  }, [newCache, newVersion]);
  assert.ok(shellHasNew, '快取中的 index.html 應為新版');

  // 3) 離線：仍可開啟新版頁面
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForTimeout(800);
  console.log('離線重新整理', await version());
  assert.equal(await version(), newVersion);
  await page.goto(base + '/app/index.html');
  assert.equal(await version(), newVersion);
  console.log('PASS');
} finally {
  await browser.close();
  srv.close();
}
