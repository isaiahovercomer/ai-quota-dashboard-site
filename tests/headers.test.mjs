// 驗證 _headers：依 Cloudflare Pages 規則（splat * 可跨 /、同名標頭多條規則以逗號串接）算出最終 Cache-Control。
// 執行：在 repo 根目錄 node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const raw = readFileSync(new URL('../_headers', import.meta.url), 'utf8');

function parse(text) {
  const rules = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) { rules.push({ pattern: line.trim(), headers: [] }); continue; }
    const m = line.trim().match(/^([^:]+):\s*(.*)$/);
    assert.ok(m && rules.length, `無法解析的行：${line}`);
    rules.at(-1).headers.push([m[1].trim().toLowerCase(), m[2].trim()]);
  }
  return rules;
}

const toRegex = (p) => new RegExp('^' + p.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
const rules = parse(raw);

function cacheControl(path) {
  const vals = rules.filter((r) => toRegex(r.pattern).test(path))
    .flatMap((r) => r.headers.filter(([k]) => k === 'cache-control').map(([, v]) => v));
  return vals.join(', ');
}
const directives = (path) => cacheControl(path).split(',').map((s) => s.trim());

test('App 入口與頁面皆為 no-cache', () => {
  for (const p of ['/', '/index.html', '/privacy.html', '/app', '/app/', '/app/index.html']) {
    assert.ok(directives(p).includes('no-cache'), `${p} → ${cacheControl(p)}`);
  }
});

test('未雜湊的 JS 與 Service Worker 為 no-cache', () => {
  for (const p of ['/app/sw.js', '/app/locale.js', '/app/i18n.js', '/locale.js']) {
    assert.ok(directives(p).includes('no-cache'), `${p} → ${cacheControl(p)}`);
  }
});

test('其他靜態資源維持一天快取', () => {
  for (const p of ['/icon.png', '/style.css', '/app/icons/icon-192.png', '/app/manifest.webmanifest']) {
    assert.equal(cacheControl(p), 'public, max-age=86400', p);
  }
});

test('疊加結果符合預期（Cloudflare 會串接同名標頭）', () => {
  assert.equal(cacheControl('/app/'), 'public, max-age=86400, no-cache');
  assert.equal(cacheControl('/app/index.html'), 'public, max-age=86400, no-cache');
});
