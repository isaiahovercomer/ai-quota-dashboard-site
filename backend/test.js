// 在 Node 模擬 Apps Script 環境，測試後端主要流程：node backend/test.js
const fs = require('fs');
const vm = require('vm');
const crypto = require('crypto');
const assert = require('assert');

const signed = (buf) => Array.from(buf, (b) => (b > 127 ? b - 256 : b));
const unsigned = (arr) => Buffer.from(arr.map((b) => b & 0xff));

let store = {};
const fetchLog = [];
let routes = {};

const Utilities = {
  getUuid: () => crypto.randomUUID(),
  newBlob: (x) => ({
    getBytes: () => signed(Buffer.from(String(x), 'utf8')),
    getDataAsString: () => unsigned(x).toString('utf8'),
  }),
  base64Encode: (arr) => unsigned(arr).toString('base64'),
  base64Decode: (s) => signed(Buffer.from(s, 'base64')),
  computeHmacSha256Signature: (value, key) =>
    signed(crypto.createHmac('sha256', unsigned(key)).update(unsigned(value)).digest()),
  computeDigest: (_alg, s) => signed(crypto.createHash('sha256').update(String(s)).digest()),
  DigestAlgorithm: { SHA_256: 'SHA_256' },
};
const props = {
  getProperty: (k) => (k in store ? store[k] : null),
  setProperty: (k, v) => { assert(String(v).length <= 9000, '屬性值超過 9KB: ' + k); store[k] = String(v); },
  deleteProperty: (k) => { delete store[k]; },
  getProperties: () => ({ ...store }),
};
function respond(code, body) { return { getResponseCode: () => code, getContentText: () => (typeof body === 'string' ? body : JSON.stringify(body)) }; }
function route(url) {
  for (const k of Object.keys(routes)) if (url.startsWith(k)) return routes[k];
  return () => respond(404, {});
}
const UrlFetchApp = {
  fetch: (url) => { fetchLog.push(url); return route(url)(url); },
  fetchAll: (reqs) => reqs.map((r) => { fetchLog.push(r.url); return route(r.url)(r.url, r.headers); }),
};
let lockHeld = false;
let beforeLock = null;
const ctx = {
  Utilities, UrlFetchApp,
  PropertiesService: { getScriptProperties: () => props },
  LockService: { getScriptLock: () => ({
    waitLock: () => { if (beforeLock) { const fn = beforeLock; beforeLock = null; fn(); } assert(!lockHeld, '重複鎖定（會卡死）'); lockHeld = true; },
    releaseLock: () => { lockHeld = false; },
  }) },
  ContentService: { createTextOutput: (s) => ({ s, setMimeType() { return this; } }), MimeType: { JSON: 'json' } },
  ScriptApp: { getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create() {} }) }) }) },
  Logger: { log() {} },
  console,
};
vm.createContext(ctx);
const code = fs.readFileSync(__dirname + '/Code.gs', 'utf8').replace(/^const /gm, 'var ');
vm.runInContext(code, ctx);

const call = (req) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(req) } }).s);
let passed = 0;
const ok = (name, fn) => { fn(); passed++; console.log('✓', name); };

// ---------- 準備 ----------
ctx.setup();
const CID = ctx.GOOGLE_CLIENT_IDS[0];
routes['https://oauth2.googleapis.com/tokeninfo'] = (url) => {
  const t = decodeURIComponent(url.split('id_token=')[1]);
  if (t === 'good-a') return respond(200, { aud: CID, iss: 'https://accounts.google.com', sub: 'A1', email: 'a@gmail.com', email_verified: 'true', exp: String(Date.now() / 1000 + 3600) });
  if (t === 'good-b') return respond(200, { aud: CID, iss: 'accounts.google.com', sub: 'B2', email: 'b@gmail.com', email_verified: 'true', exp: String(Date.now() / 1000 + 3600) });
  if (t === 'wrong-aud') return respond(200, { aud: 'someone-else', iss: 'accounts.google.com', sub: 'X', email_verified: 'true', exp: '9999999999' });
  return respond(400, { error: 'invalid_token' });
};

let sA, sB;
ok('Google 登入：建立使用者與通行證，預設 6 個勾選', () => {
  const r = call({ action: 'login', idToken: 'good-a' });
  assert(r.ok && r.session && r.email === 'a@gmail.com');
  assert.strictEqual(r.slots.length, 18);
  assert.strictEqual(r.slots.filter((s) => s.e).length, 6);
  assert.strictEqual(r.results[1].rows[0].label, '週');
  sA = r.session;
  sB = call({ action: 'login', idToken: 'good-b' }).session;
});

ok('拒絕無效 token、別人 App 的 token、無效通行證', () => {
  assert.strictEqual(call({ action: 'login', idToken: 'bad' }).error, 'INVALID_TOKEN');
  assert.strictEqual(call({ action: 'login', idToken: 'wrong-aud' }).error, 'INVALID_TOKEN');
  assert.strictEqual(call({ action: 'state', session: 'nope' }).error, 'SESSION_EXPIRED');
});

ok('金鑰加密保存，回傳只露出末 4 碼', () => {
  const r = call({ action: 'save', session: sA, service: { id: 3, key: 'sk-admin-SECRET1234', b: 100 } });
  assert(r.ok);
  assert.strictEqual(r.slots[3].keyHint, '…1234');
  assert(!JSON.stringify(r).includes('SECRET'));
  const raw = store['c_A1'];
  assert(!raw.includes('sk-admin-SECRET1234'), '設定裏不應有明文金鑰');
  assert(raw.includes('"k":"v1:'));
  assert(raw.length < 600, '只存差異：' + raw.length);
});

ok('使用者之間資料隔離', () => {
  const b = call({ action: 'state', session: sB });
  assert.strictEqual(b.slots[3].hasKey, false);
  assert.strictEqual(b.email, 'b@gmail.com');
});

ok('立即更新：OpenAI 花費、DeepSeek 餘額，帶正確金鑰', () => {
  routes['https://api.openai.com/'] = (url, h) => {
    assert.strictEqual(h.Authorization, 'Bearer sk-admin-SECRET1234');
    return respond(200, { data: [{ results: [{ amount: { value: 12.5 } }] }, { results: [{ amount: { value: 30.2 } }] }], has_more: false });
  };
  routes['https://api.deepseek.com/'] = () => respond(200, { is_available: true, balance_infos: [{ currency: 'CNY', total_balance: '110.00' }] });
  call({ action: 'save', session: sA, service: { id: 5, key: 'sk-ds' } });
  const r = call({ action: 'refresh', session: sA });
  assert(Math.abs(r.results[3].amount - 42.7) < 1e-9);
  assert.strictEqual(r.results[3].budget, 100);
  assert.strictEqual(r.results[5].balance, 110);
  assert(r.lastRefresh > 0);
});

ok('沒設金鑰的服務顯示「尚未設定金鑰」，不發請求', () => {
  const before = fetchLog.length;
  call({ action: 'toggle', session: sA, id: 7, on: true });
  const r = call({ action: 'refresh', session: sA, id: 7 });
  assert.strictEqual(r.results[7].error, '尚未設定金鑰');
  assert.strictEqual(fetchLog.length, before);
});

ok('Kimi 國際版 401 自動改試中國版（人民幣）', () => {
  routes['https://api.moonshot.ai/'] = () => respond(401, {});
  routes['https://api.moonshot.cn/'] = () => respond(200, { code: 0, data: { available_balance: 49.5 } });
  call({ action: 'save', session: sA, service: { id: 10, key: 'sk-kimi', e: true } });
  const r = call({ action: 'refresh', session: sA, id: 10 });
  assert.strictEqual(r.results[10].balance, 49.5);
  assert.strictEqual(r.results[10].currency, 'CNY');
});

ok('查詢失敗時保留舊數字，只標示錯誤', () => {
  routes['https://api.openai.com/'] = () => respond(401, {});
  const r = call({ action: 'refresh', session: sA, id: 3 });
  assert(Math.abs(r.results[3].amount - 42.7) < 1e-9);
  assert.strictEqual(r.results[3].error, '金鑰無效或已過期 (401)');
});

ok('手動輸入：儲存、到期自動回滿額', () => {
  const r = call({ action: 'save', session: sA, service: { id: 2, m1: { l: '每週', p: 96, r: false, at: Date.now() - 1000, per: 168 } } });
  assert.strictEqual(r.results[2].rows[0].percent, 0); // 已用型重置為 0
  assert(r.slots[2].m1.at > Date.now());
});

ok('App 上傳本機資料：只補帳號裏還沒設定的服務，不覆蓋已有設定', () => {
  const before = call({ action: 'state', session: sA });
  assert(before.slots[3].hasKey); // 帳號裏 OpenAI 已有金鑰
  const r = call({ action: 'import', session: sA, services: [
    { id: 3, t: 'OPENAI_COST', n: 'OpenAI API', b: 5, key: 'sk-phone' },              // 已設定過：不覆蓋
    { id: 11, t: 'OPENROUTER_CREDITS', n: 'OpenRouter', e: true, key: 'sk-or-phone1234' },   // 沒設定過：補上金鑰
    { id: 9, t: 'MANUAL', n: 'Perplexity Pro', e: true, m1: { l: '每日', p: 37, r: true, at: Date.now() + 3600000, per: 24 } },
    { id: 4, t: 'CODEX', n: 'x' },                                                      // 伺服器不支援的類型：略過
  ] });
  assert.strictEqual(r.slots[3].b, 100);
  assert.strictEqual(r.slots[3].keyHint, before.slots[3].keyHint);
  assert(r.slots[11].hasKey && r.slots[11].keyHint === '…1234' && r.slots[11].e);
  assert.strictEqual(r.slots[9].n, 'Perplexity Pro');
  assert(r.slots[9].e);
  assert.strictEqual(r.results[9].rows[0].percent, 37);
  assert.strictEqual(r.slots[4].t, 'MANUAL');
  // 第二次上傳不會再覆蓋
  const r2 = call({ action: 'import', session: sA, services: [{ id: 9, t: 'MANUAL', n: '別的', m1: { l: 'x', p: 1 } }] });
  assert.strictEqual(r2.slots[9].n, 'Perplexity Pro');
  assert.strictEqual(call({ action: 'pairCreate', session: sA }).error, 'UNKNOWN_ACTION');
  // 使用者在 App 選「用手機的」：整格改用手機的（含金鑰）
  const r3 = call({ action: 'import', session: sA, overwrite: [9, 3], services: [
    { id: 9, t: 'MANUAL', n: '手機版', m1: { l: '每日', p: 12, r: true, at: 0, per: 0 } },
    { id: 3, t: 'OPENAI_COST', n: 'OpenAI API', b: 7, key: 'sk-phone-9876' },
  ] });
  assert.strictEqual(r3.slots[9].n, '手機版');
  assert.strictEqual(r3.results[9].rows[0].percent, 12);
  assert.strictEqual(r3.slots[3].b, 7);
  assert.strictEqual(r3.slots[3].keyHint, '…9876');
});

ok('背景排程：一次平行查詢所有人', () => {
  routes['https://api.openai.com/'] = () => respond(200, { data: [{ results: [{ amount: { value: 50 } }] }] });
  call({ action: 'save', session: sB, service: { id: 3, key: 'sk-b' } });
  ctx.refreshAllUsers();
  assert.strictEqual(JSON.parse(store['r_A1'])[3].amount, 50);
  assert.strictEqual(JSON.parse(store['r_B2'])[3].amount, 50);
});

ok('超過 30 天沒用的人暫停背景更新', () => {
  store['m_B2'] = JSON.stringify({ seen: Date.now() - 31 * 86400000 });
  routes['https://api.openai.com/'] = () => respond(200, { data: [{ results: [{ amount: { value: 77 } }] }] });
  ctx.refreshAllUsers();
  assert.strictEqual(JSON.parse(store['r_A1'])[3].amount, 77);
  assert.strictEqual(JSON.parse(store['r_B2'])[3].amount, 50);
});

ok('手動重置在鎖內讀取，不覆蓋其他裝置的設定', () => {
  const cfg = ctx.getCfg('A1');
  cfg.slots[2].m1.at = Date.now() - 1000;
  cfg.slots[2].m1.per = 24;
  ctx.setCfg('A1', cfg);
  beforeLock = () => { const current = ctx.getCfg('A1'); current.slots[3].n = '其他裝置的新設定'; ctx.setCfg('A1', current); };
  const r = ctx.state('A1');
  assert.strictEqual(r.slots[3].n, '其他裝置的新設定');
  assert.strictEqual(ctx.getCfg('A1').slots[3].n, '其他裝置的新設定');
});

ok('切換類型不沿用舊金鑰', () => {
  const r = call({ action: 'save', session: sA, service: { id: 3, t: 'JSON_URL', u: 'https://example.com/data' } });
  assert.strictEqual(r.slots[3].hasKey, false);
});

ok('App 選「用手機的」且手機沒有金鑰：不沿用帳號裏的舊金鑰', () => {
  assert(call({ action: 'state', session: sA }).slots[11].hasKey);
  const r = call({ action: 'import', session: sA, overwrite: [11], services: [{ id: 11, t: 'OPENROUTER_CREDITS', n: 'OpenRouter', e: true }] });
  assert.strictEqual(r.slots[11].hasKey, false);
});

ok('背景排程期間更改設定不寫入舊結果', () => {
  call({ action: 'save', session: sA, service: { id: 5, t: 'DEEPSEEK_BALANCE', key: 'sk-ds', e: true } });
  routes['https://api.deepseek.com/'] = () => {
    ctx.saveService('A1', { id: 5, t: 'MANUAL', n: 'changed' });
    return respond(200, { is_available: true, balance_infos: [{ currency: 'CNY', total_balance: '1.00' }] });
  };
  ctx.refreshAllUsers();
  assert.strictEqual(JSON.parse(store['r_A1'])[5].balance, undefined);
});

ok('查詢期間更改設定不寫入舊結果', () => {
  call({ action: 'save', session: sA, service: { id: 3, t: 'OPENAI_COST', key: 'test-key', e: true } });
  routes['https://api.openai.com/'] = () => {
    ctx.saveService('A1', { id: 3, t: 'MANUAL', n: 'new' });
    return respond(200, { data: [{ results: [{ amount: { value: 99 } }] }] });
  };
  const r = call({ action: 'refresh', session: sA, id: 3 });
  assert.strictEqual(r.slots[3].t, 'MANUAL');
  assert.strictEqual(r.results[3].amount, undefined);
});

ok('清除金鑰、登出、刪除我的資料', () => {
  let r = call({ action: 'save', session: sA, service: { id: 3, clearKey: true } });
  assert.strictEqual(r.slots[3].hasKey, false);
  assert(call({ action: 'logout', session: sB }).ok);
  assert.strictEqual(call({ action: 'state', session: sB }).error, 'SESSION_EXPIRED');
  assert(call({ action: 'deleteMe', session: sA }).ok);
  assert(!store['c_A1'] && !store['r_A1']);
  assert.strictEqual(call({ action: 'state', session: sA }).error, 'SESSION_EXPIRED');
  assert(!store.users.includes('A1'));
});

ok('70 位使用者（每人 6 把長金鑰）資料量仍在上限內', () => {
  for (let i = 0; i < 70; i++) {
    routes['https://oauth2.googleapis.com/tokeninfo'] = () => respond(200, { aud: CID, iss: 'accounts.google.com', sub: 'U' + i, email: 'u' + i + '@gmail.com', email_verified: 'true', exp: String(Date.now() / 1000 + 3600) });
    const s = call({ action: 'login', idToken: 'x' }).session;
    for (const id of [3, 5, 7, 10, 11, 12]) call({ action: 'save', session: s, service: { id, key: 'k'.repeat(160), e: true, a: 'team-uuid-1234' } });
  }
  const total = Object.entries(store).reduce((n, [k, v]) => n + k.length + v.length, 0);
  console.log('   屬性總量約', Math.round(total / 1024), 'KB（上限 500KB）');
  assert(total < 500 * 1024);
});


ok('較早開始的查詢不能覆蓋較新結果或錯誤', () => {
  const newer = ctx.mergeResult(null, { error: 'new error' }, 200);
  const older = ctx.mergeResult(newer, { amount: 1 }, 100);
  assert.strictEqual(older.error, 'new error');
  assert.strictEqual(older.amount, undefined);
});

console.log(`\n全部 ${passed} 項通過`);
