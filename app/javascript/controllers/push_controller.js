import { Controller } from "@hotwired/stimulus"

// Registers the service worker, subscribes to push and sends the subscription to Rails.
export default class extends Controller {
  static targets = ["status"]
  static values = { vapidPublicKey: String }

  connect() {
    this.#init().catch((error) => this.#setStatus(`error: ${error.message}`))
  }

  subscribe() {
    this.#subscribe().catch((error) => this.#setStatus(`error: ${error.message}`))
  }

  async #subscribe() {
    if (!this.registration) return
    if (await Notification.requestPermission() !== "granted") return this.#setStatus("permission denied")

    const subscription = await this.registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: this.#urlBase64ToUint8Array(this.vapidPublicKeyValue)
    })
    await this.#save(subscription)
    this.#setStatus("subscribed")
  }

  async #init() {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      // iOS only exposes the Push API to web apps opened from the Home Screen
      const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
      const isStandalone = navigator.standalone || matchMedia("(display-mode: standalone)").matches
      return this.#setStatus(isIOS && !isStandalone
        ? "On iPhone, tap Share → Add to Home Screen, then open the app from the Home Screen icon to enable push"
        : "Push not supported in this browser")
    }

    this.registration = await navigator.serviceWorker.register("/service-worker")
    const existing = await this.registration.pushManager.getSubscription()
    if (existing) await this.#save(existing)
    this.#setStatus(existing ? "subscribed" : `not subscribed (permission: ${Notification.permission})`)
  }

  // Send the browser's subscription (endpoint + keys) to Rails
  #save(subscription) {
    return fetch("/push_subscriptions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": document.querySelector("meta[name=csrf-token]").content
      },
      body: JSON.stringify(subscription)
    })
  }

  #setStatus(text) {
    this.statusTarget.textContent = text
  }

  #urlBase64ToUint8Array(base64) {
    const padded = (base64 + "=".repeat((4 - base64.length % 4) % 4)).replace(/-/g, "+").replace(/_/g, "/")
    return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))
  }
}
