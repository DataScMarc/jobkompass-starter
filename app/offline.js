'use strict';
// A file opened from disk already works offline. On a web host cache only the app shell.
if (location.protocol !== 'file:' && window.isSecureContext && 'serviceWorker' in navigator) {
  const notice = document.createElement('p');
  notice.className = 'muted';
  document.querySelector('footer')?.after(notice);
  navigator.serviceWorker.register('./sw.js', {scope: './'}).then(registration => {
    function showReady() {
      if (registration.active?.state === 'activated') {
        notice.textContent = 'Die App ist auf diesem Gerät zum Offline-Öffnen bereit.';
      }
    }
    function watch() {
      const worker = registration.installing || registration.waiting;
      if (worker) worker.addEventListener('statechange', () => {
        if (worker.state === 'activated') showReady();
        if (worker.state === 'redundant' && !registration.active) {
          notice.textContent = 'Offline-Einrichtung fehlgeschlagen. Öffne die Seite erneut mit Internetverbindung.';
        }
      });
    }
    watch();
    showReady();
    registration.addEventListener('updatefound', watch);
    navigator.serviceWorker.ready.then(showReady);
  }).catch(() => {
    notice.textContent = 'Offline-Einrichtung im Browser nicht verfügbar. Das entpackte Paket funktioniert am Computer offline.';
  });
}
