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
