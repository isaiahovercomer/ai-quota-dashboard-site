import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { emptyHistory, normalizeHistory, updateHistory, validateHistory, taipeiDate, readHistory } from '../scripts/site-health-check.mjs';

const status = JSON.parse(await readFile(new URL('../health/status.json', import.meta.url)));
const require = createRequire(import.meta.url);
const trend = require('../health/trend.js');

test('台北日期、每日覆蓋及保留期限', () => {
  assert.equal(taipeiDate('2026-01-01T16:00:00Z'), '2026-01-02');
  let history = emptyHistory();
  for (let i = 0; i < 45; i++) {
    const generatedAt = new Date(Date.UTC(2026, 0, i + 1, 4)).toISOString();
    history = updateHistory(history, { ...status, generatedAt });
  }
  assert.equal(history.snapshots.length, 30);
  assert.equal(history.snapshots[0].date, '2026-01-16');
  history = updateHistory(history, { ...status, generatedAt: '2026-02-14T05:00:00Z' });
  assert.equal(history.snapshots.length, 30);
  assert.equal(history.snapshots.at(-1).generatedAt, '2026-02-14T05:00:00Z');
  assert.equal(updateHistory(history, status, { retentionDays: 1000, maxSnapshots: 5 }).snapshots.length, 5);
  assert.deepEqual(validateHistory(history), []);
  assert.ok(validateHistory({ snapshots: [] }).length);
  assert.deepEqual(normalizeHistory({ snapshots: [] }), emptyHistory());
});

test('缺少或損毀的歷史檔初始化', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'history-test-'));
  try {
    const file = path.join(dir, 'history.json');
    assert.deepEqual(await readHistory(file), emptyHistory());
    await writeFile(file, '{');
    assert.deepEqual(await readHistory(file), emptyHistory());
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('趨勢座標在範圍內且數值有限', () => {
  for (const values of [[], [10], [10, 20], [0, 40, null, 30, 200]]) {
    const result = trend.calculate(values);
    for (const p of result.points.filter(Boolean)) {
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
      assert.ok(p.x >= 0 && p.x <= result.width && p.y >= 0 && p.y <= result.height);
    }
    assert.ok(!JSON.stringify(result).includes('NaN'));
  }
});

test('巡檢主程式寫入歷史檔並可停用', async () => {
  const { main } = await import('../scripts/site-health-check.mjs');
  const dir = await mkdtemp(path.join(tmpdir(), 'main-test-'));
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => new Response(String(url).endsWith('/') ? '<html></html>' : 'missing', { status: String(url).endsWith('/') ? 200 : 404 });
    const args = ['--sites', new URL('../health/sites.json', import.meta.url).pathname, '--previous', path.join(dir, 'missing.json'), '--out', path.join(dir, 'status.json'), '--summary', path.join(dir, 'summary.md'), '--history', path.join(dir, 'history.json')];
    assert.equal(await main(args), 0);
    const history = JSON.parse(await readFile(path.join(dir, 'history.json'), 'utf8'));
    assert.deepEqual(validateHistory(history), []);
    assert.equal(history.snapshots.length, 1);
    await writeFile(path.join(dir, 'history.json'), 'damaged');
    assert.equal(await main(args), 0);
    assert.equal(JSON.parse(await readFile(path.join(dir, 'history.json'), 'utf8')).snapshots.length, 1);
    await writeFile(path.join(dir, 'history.json'), 'unchanged');
    assert.equal(await main([...args, '--no-history']), 0);
    assert.equal(await readFile(path.join(dir, 'history.json'), 'utf8'), 'unchanged');
  } finally { globalThis.fetch = originalFetch; await rm(dir, { recursive: true, force: true }); }
});
