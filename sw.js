// LR Descartables — service worker mínimo (v170).
// Solo existe para que el celular ofrezca "Instalar app". No guarda nada en caché:
// todo se pide siempre a internet, así nunca queda una versión vieja trabada en el teléfono.
self.addEventListener('install', function(){ self.skipWaiting(); });
self.addEventListener('activate', function(e){ e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function(){ /* sin caché: el navegador busca todo normalmente */ });
