// 離線快取：頁面本身「網路優先」（確保拿到最新版），圖示等靜態檔快取優先；後端資料一律走網路。
// 對網路的請求一律繞過瀏覽器 HTTP 快取（install 用 reload、其餘用 no-cache 重新驗證），避免拿到舊檔。
const CACHE = 'aq-v11';
const SHELL = ['./', 'index.html', 'locale.js', 'i18n.js', 'manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const ks = await caches.keys();
    const hadOld = ks.some((k) => k !== CACHE);
    await Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
    // 從舊版升級時，把已開著的頁面重新載入成新版（避免卡在快取裡的舊版）
    if (hadOld) (await self.clients.matchAll({ type: 'window' })).forEach((c) => c.navigate(c.url).catch(() => {}));
  })());
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const isPage = e.request.mode === 'navigate' || u.pathname.endsWith('.html') || u.pathname.endsWith('/');
  e.respondWith(caches.open(CACHE).then(async (c) => {
    if (isPage) {
      // navigate 請求不能用 new Request() 複製；fetch(request, init) 會把 mode 改成 same-origin，可以用
      try { const r = await fetch(e.request, { cache: 'no-cache' }); if (r.ok) c.put(e.request, r.clone()); return r; }
      catch (_) { return (await c.match(e.request)) || (await c.match('index.html')); }
    }
    const hit = await c.match(e.request);
    const net = fetch(e.request, { cache: 'no-cache' }).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
