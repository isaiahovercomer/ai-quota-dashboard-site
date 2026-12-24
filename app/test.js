// 在 Node 模擬瀏覽器，測試前端主要修正：node app/test.js
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const nodes = {};
const node = id => nodes[id] ||= { classList: { add() {}, remove() {}, toggle() {} }, innerHTML: '', textContent: '', disabled: false };
const intervals = [], listeners = {};
let response = { ok: true }, fail = null, requests = [];
const local = {};
const storage = { getItem: k => (k in local ? local[k] : null), setItem: (k, v) => { local[k] = String(v); }, removeItem: k => { delete local[k]; } };
const ctx = { console, URLSearchParams, URL, Date, JSON, setTimeout() {}, clearTimeout() {}, setInterval: f => intervals.push(f),
  document: { getElementById: node, querySelectorAll: () => [], addEventListener: (k, f) => { (listeners[k] ||= []).push(f); }, hidden: false },
  window: { addEventListener() {} }, navigator: {}, location: { origin: 'https://example.test', pathname: '/app/', search: '', hash: '' },
  localStorage: storage, sessionStorage: storage, matchMedia: () => ({ matches: false }), confirm: () => true,
  AQLocale: { current: () => 'zh' }, AQI18n: { translate: v => v },
  fetch: async (_url, opts) => { requests.push(JSON.parse(opts.body)); if (fail) throw fail; return { json: async () => response }; } };
vm.createContext(ctx); vm.runInContext(script, ctx);
const run = code => vm.runInContext(code, ctx);
let passed = 0;
const ok = async (name, fn) => { await fn(); passed++; console.log('✓', name); };

(async () => {
  await ok('定期更新在 showApp 啟動且只啟動一次（剛登入也會更新）', () => {
    run('showApp(); showApp()');
    assert.strictEqual(intervals.length, 2);
    assert.strictEqual(listeners.visibilitychange.length, 1);
  });

  await ok('刪除我的資料失敗時不登出，並提示刪除失敗', async () => {
    run("session='active'; S={slots:[],results:{}}");
    fail = new Error('連線失敗');
    await run('deleteMe()');
    fail = null;
    assert.strictEqual(run('session'), 'active');
    assert.match(node('toast').textContent, /^刪除失敗，請重試：/);
    response = { ok: false, error: 'SESSION_EXPIRED' };
    await run('deleteMe()');
    assert.match(node('toast').textContent, /^刪除失敗，請重試：登入已過期/);
    run("session='active'; S={slots:[],results:{}}");
    response = { ok: true };
    await run('deleteMe()');
    assert.strictEqual(run('session'), '');
    assert.strictEqual(node('toast').textContent, '已刪除你的資料');
  });

  await ok('勾選同步失敗時還原狀態，並擋住重複點擊', async () => {
    run("session='active'; S={slots:[{id:0,t:'MANUAL',n:'服務',e:true,m1:{},m2:{}}],results:{}}; render()");
    assert.match(node('list').innerHTML, /aria-pressed="true"/);
    fail = new Error('連線失敗');
    const first = run('toggle(0)');
    assert.strictEqual(run('S.slots[0].e'), false);
    const before = requests.length;
    await run('toggle(0)'); // 進行中：不送第二次
    assert.strictEqual(requests.length, before);
    await first;
    fail = null;
    assert.strictEqual(run('S.slots[0].e'), true);
    assert.match(node('list').innerHTML, /aria-pressed="true"/);
    assert.match(node('toast').textContent, /^同步失敗，請重試：/);
  });

  await ok('切換資料來源時不沿用已儲存的金鑰，切回原類型才恢復', async () => {
    run("S={slots:[{id:0,t:'OPENAI_COST',n:'OpenAI',e:true,b:0,a:'',u:'',hasKey:true,keyHint:'…1234',m1:{l:'',p:100,r:true,at:0,per:0},m2:{l:'',p:100,r:true,at:0,per:0}}],results:{}}");
    run("openEdit(0); E.key='typed-secret'; pickType('JSON_URL')");
    assert.strictEqual(run('E.key'), '');
    assert.strictEqual(run('E.hasKey'), false);
    assert.strictEqual(run('E.clearKey'), true);
    assert.match(node('eBody').innerHTML, /aria-pressed="true"/);
    run("pickType('OPENAI_COST')");
    assert.strictEqual(run('E.hasKey'), true);
    assert.strictEqual(run('E.clearKey'), false);
    run("E.clearKey=true;E.keyCleared=true; pickType('JSON_URL'); pickType('OPENAI_COST')");
    assert.strictEqual(run('E.clearKey'), true, '使用者明確清除的金鑰，切回原類型仍要清除');
    response = { ok: true, slots: run('S.slots'), results: {} };
    run("pickType('JSON_URL'); E.u='https://example.com/data'");
    await run('saveEdit(false)');
    const sent = requests.at(-1).service;
    assert.strictEqual(sent.key, undefined);
    assert.strictEqual(sent.clearKey, true);
  });

  console.log(`\n全部 ${passed} 項通過`);
})().catch(e => { console.error(e); process.exitCode = 1; });
