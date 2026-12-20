// 관찰일지: 앱 파일만 담아 두고 인터넷 없이 열리게 한다. 기록은 여기 담지 않는다.
// 앱을 새로 올릴 때마다 이 이름을 올린다. 새 이름이면 모든 파일을 한꺼번에 새로 받는다
const CACHE = 'observation-log-v4';
const FILES = [
  './', 'index.html', 'css/app.css', 'js/app.js', 'js/logic.js', 'js/store.js',
  'fonts/pl-400.woff2', 'fonts/pl-700.woff2', 'fonts/pl-800-num.woff2',
  'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/apple-touch-icon.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];
// 새 판은 모든 파일을 받은 뒤에야 쓰기 시작한다(하나라도 실패하면 옛 판을 그대로 쓴다).
// cache: 'reload' 로 브라우저가 들고 있던 옛 파일 대신 서버의 새 파일을 받는다
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// 앱 파일은 지금 판의 캐시에서만 꺼낸다. 판이 섞이지 않게 뒤에서 하나씩 바꾸지 않는다
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(req, { ignoreSearch: true })
      || (req.mode === 'navigate' ? await c.match('./') : undefined);
    return hit || fetch(req);
  }));
});
