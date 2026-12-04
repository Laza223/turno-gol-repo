// Apagador del service worker de push (fin del push web, 2026-12-01:
// docs/decisions/2026-12-01-fin-de-push-y-avisos-por-whatsapp.md).
//
// La app ya no registra ningún service worker, pero los navegadores que
// activaron notificaciones tienen instalado el viejo `/sw.js`. Al navegar, el
// navegador busca una versión nueva de este archivo: ésta da de baja la
// suscripción de push del dispositivo y se desinstala sola.
//
// Se borra del repo pasado el 2027-02-01: para entonces cualquier navegador que
// haya vuelto a entrar ya la corrió.

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const subscription = await self.registration.pushManager.getSubscription()
        if (subscription) await subscription.unsubscribe()
      } catch {
        // Sin suscripción o sin soporte: nada que dar de baja.
      }
      await self.registration.unregister()
    })(),
  )
})
