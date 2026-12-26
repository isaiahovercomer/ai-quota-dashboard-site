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
    const detach = line.trim().match(/^!\s+(.+)$/);
    if (detach) { assert.ok(rules.length); rules.at(-1).headers.push([detach[1].toLowerCase(), null]); continue; }
    const m = line.trim().match(/^([^:]+):\s*(.*)$/);
    assert.ok(m && rules.length, `無法解析的行：${line}`);
    rules.at(-1).headers.push([m[1].trim().toLowerCase(), m[2].trim()]);
  }
  return rules;
}

const toRegex = (p) => new RegExp('^' + p.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
const rules = parse(raw);

function cacheControl(path) {
  let vals = [];
  for (const rule of rules.filter((r) => toRegex(r.pattern).test(path))) {
    for (const [key, value] of rule.headers) {
      if (key !== 'cache-control') continue;
      if (value === null) vals = [];
      else vals.push(value);
    }
  }
  return vals.join(', ');
}

test('App 入口與頁面皆為 no-cache', () => {
  for (const p of ['/', '/index.html', '/privacy.html', '/app', '/app/', '/app/index.html']) {
    assert.equal(cacheControl(p), 'no-cache, must-revalidate', p);
    assert.ok(!cacheControl(p).includes('max-age'), p);
  }
});

test('未雜湊的 JS 與 Service Worker 為 no-cache', () => {
  for (const p of ['/app/sw.js', '/app/locale.js', '/app/i18n.js', '/locale.js']) {
    assert.equal(cacheControl(p), 'no-cache, must-revalidate', p);
    assert.ok(!cacheControl(p).includes('max-age'), p);
  }
});

test('其他靜態資源維持一天快取', () => {
  for (const p of ['/icon.png', '/style.css', '/app/icons/icon-192.png', '/app/manifest.webmanifest']) {
    assert.equal(cacheControl(p), 'public, max-age=86400', p);
  }
});

test('移除較早標頭後只保留重新設定的值', () => {
  assert.equal(cacheControl('/app/'), 'no-cache, must-revalidate');
  assert.equal(cacheControl('/app/index.html'), 'no-cache, must-revalidate');
});
