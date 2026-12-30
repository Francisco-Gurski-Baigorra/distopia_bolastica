// Só para os avisos de menção no celular: lá, o navegador só deixa mostrar notificação por aqui.
// Não guarda nem intercepta nenhum arquivo.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((abas) => {
    if (!abas.length) return self.clients.openWindow('/');
    abas[0].postMessage({ abrirCanal: e.notification.data });
    return abas[0].focus();
  }));
});
