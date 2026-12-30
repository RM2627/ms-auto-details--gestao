// MS AUTO DETAILS — service worker do app instalável.
// Guarda só os arquivos do próprio site (telas, estilos, ícones). Dados de clientes, orçamentos
// e fotos vêm sempre do Supabase e nunca são armazenados aqui.
const VERSION = "ms-app-v3";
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
  // Páginas: busca a mais nova; se a internet demorar mais de 2,5 s, abre a última guardada na hora
  // (a nova fica guardada para a próxima abertura). Sem conexão, a última guardada.
  if (request.mode === "navigate") {
    const network = fetch(request).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(request, copy)); } return res; });
    const cached = () => caches.match(request, { ignoreSearch: true }).then((hit) => hit || caches.match(scope));
    event.respondWith(new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => cached().then((hit) => { if (hit && !done) { done = true; resolve(hit); } }), 2500);
      network.then((res) => { if (!done) { done = true; clearTimeout(timer); resolve(res); } })
        .catch(() => cached().then((hit) => { if (!done) { done = true; clearTimeout(timer); resolve(hit || Response.error()); } }));
    }));
    event.waitUntil(network.catch(() => {}));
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
