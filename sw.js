/* Service Worker для офлайн-оболочки PWA.
 * При каждом открытии онлайн файлы загружаются заново (сеть — в приоритете),
 * а копия в кэше нужна только для работы без интернета.
 * Если меняете файлы приложения, увеличьте номер версии в CACHE_NAME. */

const CACHE_NAME = 'status-app-v12';
const INDEX_URL = new URL('./index.html', self.location.href).href;

const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './config.js',
  './manifest.webmanifest',
  './vendor/supabase.js',
  './vendor/fonts/golos-text-cyrillic.woff2',
  './vendor/fonts/golos-text-latin.woff2',
  './icons/favicon-32.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

function assetUrl(path) {
  return new URL(path, self.location.href).href;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          ASSETS.map((path) => {
            const url = assetUrl(path);
            // Берём файлы из сети мимо кэша браузера, чтобы новая версия была свежей
            return fetch(new Request(url, { cache: 'no-store' })).then((response) => {
              if (!response.ok) throw new Error('Не удалось загрузить ' + path);
              return cache.put(url, response);
            });
          })
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      const oldKeys = keys.filter((key) => key.startsWith('status-app-') && key !== CACHE_NAME);
      await Promise.all(oldKeys.map((key) => caches.delete(key)));
      await self.clients.claim();

      // Если это обновление уже установленного приложения — перезагружаем открытые
      // страницы, чтобы они сразу получили новые файлы без ручного обновления.
      // Перезагрузку не ждём: её запрос должен обслужить этот же service worker,
      // а он начнёт принимать запросы только после завершения активации.
      if (oldKeys.length) {
        const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of clients) {
          if (typeof client.navigate === 'function') {
            client.navigate(client.url).catch(() => null);
          }
        }
      }
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Запросы к Supabase и другим внешним адресам всегда идут в сеть напрямую.
  if (url.origin !== self.location.origin) return;

  // Страницы: сначала сеть, при отсутствии связи — сохранённая оболочка.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            event.waitUntil(
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(INDEX_URL, copy))
                .catch(() => {})
            );
          }
          return response;
        })
        .catch(() => caches.match(INDEX_URL))
    );
    return;
  }

  // Остальные свои файлы: сначала сеть (чтобы обновления применялись сразу),
  // при отсутствии связи — копия из кэша.
  event.respondWith(
    fetch(request, { cache: 'no-store' })
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          event.waitUntil(
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put(request, copy))
              .catch(() => {})
          );
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});
