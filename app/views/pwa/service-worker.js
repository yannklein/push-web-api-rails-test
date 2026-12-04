self.addEventListener("push", (event) => {
  const { title, body } = event.data ? event.data.json() : { title: "Push received" }
  event.waitUntil(self.registration.showNotification(title, { body }))
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  event.waitUntil(clients.openWindow("/"))
})
