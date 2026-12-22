/* G-PM: 사이트 파일을 항상 서버에서 최신인지 확인하고 가져온다 (GitHub Pages의 10분 캐시 때문에 수정이 늦게 보이는 문제 방지).
   변경이 없으면 304로 가볍게 끝나고, 오프라인이면 마지막으로 받은 파일을 쓴다. */
const CACHE = "gpm-fallback-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin || r.headers.has("range")) return;
  e.respondWith(fetch(r, { cache: "no-cache" }).then(res => {
    if (res.ok && res.status === 200) { const c = res.clone(); caches.open(CACHE).then(k => k.put(r, c)).catch(() => {}); }
    return res;
  }).catch(() => caches.match(r).then(m => m || Response.error())));
});
