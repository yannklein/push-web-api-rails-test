class CreateSubscriptions < ActiveRecord::Migration[8.1]
  def change
    create_table :subscriptions do |t|
      t.string :endpoint
      t.string :p256dh
      t.string :auth

      t.timestamps
    end
    add_index :subscriptions, :endpoint, unique: true
  end
end
