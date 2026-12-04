namespace :push do
  desc "Send a push notification to every subscribed browser"
  task :notify, [:title, :body] => :environment do |_task, args|
    title = args[:title] || "Hello from Rails 👋"
    body = args[:body] || "Sent from a rake task"

    PushSubscription.find_each { |subscription| subscription.push(title:, body:) }
    puts "Sent to #{PushSubscription.count} subscription(s)"
  end
end
