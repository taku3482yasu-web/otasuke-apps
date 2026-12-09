// お助けアプリズのサービスワーカー（ポータルと中の5アプリをまとめて受け持つ。スコープ /otasuke-apps/）
//
// - 画面の部品（HTML・JS・CSS・アイコン）: まずネットから取る（更新がすぐ反映される）。
//   つながらない・3 秒以上かかるときは、前回キャッシュしたものを返す
// - ライダー図鑑の商品データ（/rider-toy/data/list.json。買ったあと帳・楽しみカレンダーが読む）:
//   キャッシュがあればすぐ返し、裏でネットから最新を取ってキャッシュを更新する
// - 商品画像など、ほかのサイトのものは扱わない
//
// キャッシュの形を変えたときや、アプリを足したときは VERSION を上げる（古いキャッシュが消える）

const VERSION = 'v2';
const SHELL = `otasuke-shell-${VERSION}`;
const DATA = `otasuke-data-${VERSION}`;
const APPS = ['gacha', 'toybox', 'daily', 'calendar', 'roulette'];
const SHELL_FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './icons/apps/rider-toy.png',
  './icons/apps/ark-helper.svg',
  './common/common.css',
  './common/common.js',
  './gacha/gameinfo.js',
  './roulette/random.js',
  ...APPS.flatMap((a) => [`./${a}/`, `./${a}/app.js`, `./${a}/manifest.webmanifest`, `./${a}/icon-192.png`, `./${a}/icon-180.png`]),
];
const RIDER_DATA = '/rider-toy/data/list.json';

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      await cache.addAll(SHELL_FILES);
      await (await caches.open(DATA)).add(RIDER_DATA).catch(() => {}); // 図鑑のデータは取れなくても入れる
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL, DATA]);
      for (const key of await caches.keys()) if (key.startsWith('otasuke-') && !keep.has(key)) await caches.delete(key);
      await self.clients.claim();
    })()
  );
});

function stripQuery(request) {
  const url = new URL(request.url);
  url.search = '';
  return url.href;
}
function fetchWithTimeout(request, ms) {
  return Promise.race([fetch(request), new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
}

// 画面の部品: まずネット、だめならキャッシュ。ページなら、そのアプリのトップ → ポータルの順に探す
async function networkFirst(request) {
  const cache = await caches.open(SHELL);
  const key = stripQuery(request);
  try {
    const res = await fetchWithTimeout(request, 3000);
    if (res.ok) await cache.put(key, res.clone());
    return res;
  } catch (err) {
    const hit = (await cache.match(key)) || (await cache.match(key + (key.endsWith('/') ? 'index.html' : '')));
    if (hit) return hit;
    if (request.mode === 'navigate') {
      const scope = new URL('./', self.location).href;
      const app = APPS.find((a) => key.startsWith(scope + a + '/'));
      const fallback = (app && (await cache.match(scope + app + '/'))) || (await cache.match(scope));
      if (fallback) return fallback;
    }
    throw err;
  }
}

// 図鑑のデータ: キャッシュをすぐ返し、裏で更新
async function staleWhileRevalidate(event) {
  const cache = await caches.open(DATA);
  const key = stripQuery(event.request);
  const cached = await cache.match(key);
  const refresh = fetch(key, { cache: 'no-cache' }).then(async (res) => {
    if (res.ok) await cache.put(key, res.clone());
    return res;
  });
  if (cached) {
    event.waitUntil(refresh.catch(() => {}));
    return cached;
  }
  return refresh;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === RIDER_DATA) return event.respondWith(staleWhileRevalidate(event));
  if (url.pathname.startsWith(new URL('./', self.location).pathname)) event.respondWith(networkFirst(request));
});
