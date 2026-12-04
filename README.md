# push-web-api-rails-test

A minimal Rails 8 app for one use case: **a rake task sends a push notification to the web app**.

## Run

```bash
bundle install
rails db:migrate
rails server
```

1. Open http://localhost:3000 in Chrome, Firefox or Edge and click **Enable push**.
2. In another terminal, send a notification:

```bash
rails push:notify
```

```bash
rails "push:notify[Hi,This is a custom message]"
```

The notification shows up even after the tab is closed.

- Push needs `localhost` or HTTPS. To test on a phone, deploy the app or expose it through an HTTPS tunnel.
- On iPhone (iOS 16.4 and later), push only works after the page is added to the Home Screen and opened from there.
- The VAPID keys are in `config/credentials.yml.enc`, which only `config/master.key` can decrypt. That key is git-ignored. On a fresh clone, delete `config/credentials.yml.enc` and add your own keys (step 2 below).

## How it works

1. **Browser:** the page registers a service worker and calls `pushManager.subscribe()` with the server's VAPID public key. The browser's push service (FCM, Mozilla or Apple) returns a subscription: an `endpoint` URL plus the `p256dh` and `auth` encryption keys. The page POSTs it to Rails.
2. **Rails:** saves the subscription in the database. The rake task runs later, in its own process, so the database is how it knows where to send.
3. **Rake task:** for each subscription, encrypts the message with the subscription's keys, signs the request with the VAPID private key and POSTs it to the `endpoint`.
4. **Service worker:** wakes up on the `push` event and shows the notification.

## Files created or changed for push

Everything else is a standard Rails app with Stimulus.

### 1. `Gemfile`: add the `web-push` gem

It handles payload encryption and VAPID signing. Added with `bundle add web-push`.

```ruby
gem "web-push", ">= 3.1"
```

### 2. `config/credentials.yml.enc`: VAPID key pair

The key pair identifies this server to push services. The public key goes to the browser, the private key signs each push. Generate a pair with `rails runner 'k = WebPush.generate_key; puts k.public_key, k.private_key'`, then paste it in with `rails credentials:edit`.

```yaml
vapid:
  public_key: B...   # 65-byte P-256 public key, base64url
  private_key: ...   # 32-byte private key, base64url
```

### 3. `app/views/layouts/application.html.erb`: link the manifest

The generated tag was commented out. iOS needs the manifest (`"display": "standalone"`) to treat the page as a Home Screen web app, which iOS requires for push. `app/views/pwa/manifest.json.erb` is the file Rails generates, unchanged.

```erb
<%= tag.link rel: "manifest", href: pwa_manifest_path(format: :json) %>
```

### 4. `config/routes.rb`: PWA files and the subscribe endpoint

The two PWA routes are generated commented out; they are now on. They serve the service worker and manifest from `app/views/pwa/`. `POST /push_subscriptions` saves a browser's subscription.

```ruby
Rails.application.routes.draw do
  get "up" => "rails/health#show", as: :rails_health_check

  # Serve app/views/pwa/* (manifest + service worker)
  get "manifest" => "rails/pwa#manifest", as: :pwa_manifest
  get "service-worker" => "rails/pwa#service_worker", as: :pwa_service_worker

  root "home#index"
  resources :push_subscriptions, only: :create
end
```

### 5. `app/views/pwa/service-worker.js`: show the notification

Rails generates this file with the push code commented out. The `push` event shows the notification and `notificationclick` opens the app.

```js
self.addEventListener("push", (event) => {
  const { title, body } = event.data ? event.data.json() : { title: "Push received" }
  event.waitUntil(self.registration.showNotification(title, { body }))
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  event.waitUntil(clients.openWindow("/"))
})
```

### 6. `app/controllers/home_controller.rb` and `app/views/home/index.html.erb`: the page

`data-controller="push"` attaches the Stimulus controller, the VAPID public key is passed in as a Stimulus value, and the button calls `push#subscribe`.

```ruby
class HomeController < ApplicationController
  def index
  end
end
```

```erb
<h1>Push Test (Rails)</h1>

<div data-controller="push" data-push-vapid-public-key-value="<%= Rails.application.credentials.vapid.public_key %>">
  <p>Status: <strong data-push-target="status">…</strong></p>
  <button data-action="push#subscribe">Enable push</button>
</div>

<p>Then send a notification from your terminal: <code>rails push:notify</code></p>
```

### 7. `app/javascript/controllers/push_controller.js`: subscribe in the browser

When the controller connects, it registers the service worker and, if this browser is already subscribed, sends the subscription to Rails again. `subscribe()` asks for permission, subscribes with the VAPID public key and POSTs the subscription with the CSRF token. On iPhone in a browser tab it shows an Add to Home Screen hint instead.

```js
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
```

### 8. `app/controllers/push_subscriptions_controller.rb`: save a subscription

Takes the JSON from `PushSubscription.toJSON()` (`endpoint` and `keys`). If the same browser subscribes again, its row is updated instead of duplicated.

```ruby
class PushSubscriptionsController < ApplicationController
  def create
    subscription = PushSubscription.find_or_initialize_by(endpoint: params.require(:endpoint))
    subscription.update!(p256dh: params.dig(:keys, :p256dh), auth: params.dig(:keys, :auth))
    head :created
  end
end
```

### 9. `db/migrate/20261204134833_create_push_subscriptions.rb`: subscriptions table

One row per browser that subscribed. Generated with `rails g model PushSubscription endpoint:string:uniq p256dh:string auth:string`. The model is not called `Subscription` because Rails reserves that name.

```ruby
class CreatePushSubscriptions < ActiveRecord::Migration[8.1]
  def change
    create_table :push_subscriptions do |t|
      t.string :endpoint
      t.string :p256dh
      t.string :auth

      t.timestamps
    end
    add_index :push_subscriptions, :endpoint, unique: true
  end
end
```

### 10. `app/models/push_subscription.rb`: send one push

`WebPush.payload_send` encrypts the JSON message for this browser and POSTs it to the push service. When the push service says the subscription has expired, it gets deleted, so one stale browser doesn't stop the rake task.

```ruby
class PushSubscription < ApplicationRecord
  validates :endpoint, :p256dh, :auth, presence: true

  def push(title:, body:)
    WebPush.payload_send(
      message: { title:, body: }.to_json,
      endpoint:, p256dh:, auth:,
      vapid: {
        subject: "mailto:admin@example.com",
        public_key: Rails.application.credentials.vapid.public_key,
        private_key: Rails.application.credentials.vapid.private_key
      }
    )
  rescue WebPush::ExpiredSubscription, WebPush::InvalidSubscription
    destroy # the browser unsubscribed: forget it
  end
end
```

### 11. `lib/tasks/push.rake`: the rake task

Sends the notification to every saved subscription. The title and body are optional task arguments.

```ruby
namespace :push do
  desc "Send a push notification to every subscribed browser"
  task :notify, [:title, :body] => :environment do |_task, args|
    title = args[:title] || "Hello from Rails 👋"
    body = args[:body] || "Sent from a rake task"

    PushSubscription.find_each { |subscription| subscription.push(title:, body:) }
    puts "Sent to #{PushSubscription.count} subscription(s)"
  end
end
```

