/* 輕量 Service Worker：僅讓瀏覽器辨識為可安裝 PWA，採用網路優先策略確保每次更新立即生效 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
