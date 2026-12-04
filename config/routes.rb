Rails.application.routes.draw do
  get "up" => "rails/health#show", as: :rails_health_check

  # Serve app/views/pwa/* (manifest + service worker)
  get "manifest" => "rails/pwa#manifest", as: :pwa_manifest
  get "service-worker" => "rails/pwa#service_worker", as: :pwa_service_worker

  root "home#index"
  resources :push_subscriptions, only: :create
  resource :push, only: :create
end
