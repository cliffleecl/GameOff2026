/* 輕量 Service Worker：不攔截 fetch，避免額外執行緒開銷並確保每次更新即時生效 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
