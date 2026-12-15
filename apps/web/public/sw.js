/* familyOS service worker: reminders (ADR-0010) and, since 6.12.2026, an offline app shell for the child view.
   Caches ONLY page shells and static files of the child view – never data: no /api, no other origin (Supabase),
   no POST. Pages: network first, the cached copy only without network. Hashed static files: cache first. */
const SHELL = "fos-shell-v1";
const STATIC = /^\/(_next\/static\/|learning-coach\/|brand\/|art\/|apple-icon\.png|icon\.png|manifest\.webmanifest)/;
const PAGES = /^\/explore(\/|$)/;
function decide(req) {
  if (req.method !== "GET") return "pass";
  const u = new URL(req.url);
  if (u.origin !== self.location.origin || u.pathname.startsWith("/api/")) return "pass";
  if (STATIC.test(u.pathname)) return "static";
  if (PAGES.test(u.pathname)) return "page";
  return "pass";
}
self.__fosDecide = decide; // for the unit test
self.addEventListener("fetch", event => {
  const how = decide(event.request);
  if (how === "pass") return;
  event.respondWith((async () => {
    const cache = await caches.open(SHELL);
    if (how === "static") {
      const hit = await cache.match(event.request);
      if (hit) return hit;
      const res = await fetch(event.request);
      if (res.ok) cache.put(event.request, res.clone());
      return res;
    }
    try {
      const res = await fetch(event.request);
      if (res.ok && res.type === "basic") cache.put(event.request, res.clone());
      return res;
    } catch (e) {
      const hit = await cache.match(event.request, { ignoreSearch: event.request.mode === "navigate" });
      if (hit) return hit;
      if (event.request.mode === "navigate") { const home = await cache.match("/explore"); if (home) return home; }
      throw e;
    }
  })());
});
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("fos-shell-") && k !== SHELL).map(k => caches.delete(k))))));
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("push", event => {
  let msg = { title: "familyOS", body: "", url: "/", tag: undefined };
  try { msg = { ...msg, ...event.data.json() }; } catch { /* plain text or empty */ }
  const url = typeof msg.url === "string" && msg.url.startsWith("/") ? msg.url : "/";
  event.waitUntil(self.registration.showNotification(msg.title, {
    body: msg.body, tag: msg.tag, data: { url }, icon: "/apple-icon.png", badge: "/brand/v3/icon-192.png", lang: "de"
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? "/", self.location.origin).href;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) { if ("focus" in c) { await c.navigate(url).catch(() => {}); return c.focus(); } }
    return self.clients.openWindow(url);
  })());
});
