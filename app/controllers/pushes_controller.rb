class PushesController < ApplicationController
  def create
    PushSubscription.find_each do |subscription|
      subscription.push(title: "Hello from Rails 👋", body: "Sent at #{Time.current.strftime('%H:%M:%S')}")
    end
    redirect_to root_path, notice: "Push sent to #{PushSubscription.count} subscription(s)"
  end
end
