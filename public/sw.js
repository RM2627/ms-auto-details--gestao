// MS AUTO DETAILS — service worker do app instalável.
// Guarda só os arquivos do próprio site (telas, estilos, ícones). Dados de clientes, orçamentos
// e fotos vêm sempre do Supabase e nunca são armazenados aqui.
const VERSION = "ms-app-v2";
const scope = new URL(self.registration.scope).pathname;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll([scope, `${scope}login/`]).catch(() => {})).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || !url.pathname.startsWith(scope)) return;
  // Arquivos com nome versionado: do cache primeiro.
  if (url.pathname.includes("/_next/static/") || url.pathname.includes("/marca/")) {
    event.respondWith(caches.match(request).then((hit) => hit || fetch(request).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(request, copy)); } return res; })));
    return;
  }
  // Páginas: sempre a versão mais nova da internet; sem conexão, a última guardada.
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(request, copy)); } return res; }).catch(() => caches.match(request, { ignoreSearch: true }).then((hit) => hit || caches.match(scope))));
  }
});

// Toque na notificação do "Acompanhe seu serviço": volta para a página aberta.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const page = list.find((c) => c.url.includes("/acompanhar/"));
    return page ? page.focus() : undefined;
  }));
});
