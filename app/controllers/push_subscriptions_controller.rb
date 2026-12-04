class PushSubscriptionsController < ApplicationController
  def create
    subscription = PushSubscription.find_or_initialize_by(endpoint: params.require(:endpoint))
    subscription.update!(p256dh: params.dig(:keys, :p256dh), auth: params.dig(:keys, :auth))
    head :created
  end
end
