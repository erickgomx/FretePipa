const CACHE_NAME = 'fretepipa-v3';
const ASSETS_PARA_CACHE = [
  '/',
  '/quinzenas',
  '/configuracoes',
  '/icon.svg',
  '/manifest.webmanifest',
];

// Instalação do Service Worker e pré-cache de rotas principais
self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(ASSETS_PARA_CACHE).catch(err => {
        console.warn('[SW] Falha em cache parcial de assets iniciais:', err);
      });
    })
  );
});

// Ativação e limpeza de caches antigos
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(chaves => {
      return Promise.all(
        chaves.map(chave => {
          if (chave !== CACHE_NAME) {
            return caches.delete(chave);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Interceptação de requisições com estratégia Network-First e fallback Offline
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);

  // Não intercepta chamadas de API (elas já tratam fallback no client)
  if (url.pathname.startsWith('/api/')) {
    return;
  }

  // Apenas métodos GET
  if (event.request.method !== 'GET') {
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then(respostaRede => {
        // Se a resposta for válida, guarda no cache para abertura offline futura
        if (respostaRede && respostaRede.status === 200) {
          const respostaClone = respostaRede.clone();
          caches.open(CACHE_NAME).then(cache => {
            cache.put(event.request, respostaClone);
          });
        }
        return respostaRede;
      })
      .catch(async () => {
        // Se a rede falhar (Modo Avião / Sem 4G em Pipa), busca no cache
        const cache = await caches.open(CACHE_NAME);
        const match = await cache.match(event.request);
        if (match) {
          return match;
        }

        // Se for navegação de página HTML, entrega a home offline
        if (event.request.mode === 'navigate') {
          const matchHome = await cache.match('/');
          if (matchHome) return matchHome;
        }

        return new Response('Offline — FretePipa', {
          status: 503,
          statusText: 'Offline',
          headers: { 'Content-Type': 'text/plain' },
        });
      })
  );
});
