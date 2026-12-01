const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const nodes = {};
const node = id => nodes[id] ||= { classList: { add() {}, remove() {}, toggle() {} }, innerHTML: '', textContent: '' };
const intervals = [], listeners = {};
let response = { ok: true }, accepted = true, confirmations = [], requests = 0;
const storage = { getItem: () => '', setItem() {}, removeItem() {} };
const ctx = { console, URLSearchParams, URL, Date, setTimeout() {}, clearTimeout() {}, setInterval: f => intervals.push(f),
  document: { getElementById: node, addEventListener: (k, f) => { (listeners[k] ||= []).push(f); }, hidden: false },
  window: { addEventListener() {} }, navigator: {}, location: { origin: 'https://example.test', pathname: '/app/', search: '', hash: '' },
  localStorage: storage, sessionStorage: storage, matchMedia: () => ({ matches: false }),
  confirm: message => { confirmations.push(message); return accepted; }, fetch: async () => { requests++; return { json: async () => response }; } };
vm.createContext(ctx); vm.runInContext(script, ctx);
(async () => {
  vm.runInContext('showApp(); showApp()', ctx);
  assert.strictEqual(intervals.length, 2); assert.strictEqual(listeners.visibilitychange.length, 1);
  vm.runInContext("session='active'; S={slots:[],results:{}}", ctx);
  response = { ok: false, error: 'SESSION_EXPIRED' };
  await vm.runInContext('deleteMe()', ctx);
  assert.strictEqual(vm.runInContext('session', ctx), 'active');
  assert.match(node('toast').textContent, /刪除失敗/);
  response = { ok: true };
  await vm.runInContext('deleteMe()', ctx);
  assert.strictEqual(vm.runInContext('session', ctx), '');
  vm.runInContext("S={slots:[{id:0,t:'MANUAL',n:'服務',e:true}],results:{}}; render()", ctx);
  assert.match(node('list').innerHTML, /aria-pressed="true"/);
  vm.runInContext('S.slots[0].e=false; render()', ctx);
  assert.match(node('list').innerHTML, /aria-pressed="false"/);
  vm.runInContext("S=demoState(); openEdit(3); E.key='new-key'", ctx);
  accepted = false; const before = requests;
  await vm.runInContext('saveEdit(true)', ctx);
  assert.strictEqual(requests, before);
  assert.match(confirmations.at(-1), /https:\/\/api.openai.com/);
  console.log('前端：定期更新初始化、刪除失敗／成功、無障礙狀態、金鑰接收網址確認 5 項通過');
})().catch(e => { console.error(e); process.exitCode = 1; });
