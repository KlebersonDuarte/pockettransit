import Config

config :pocket_transit, PocketTransitWeb.Endpoint,
  adapter: Bandit.PhoenixAdapter,
  pubsub_server: PocketTransit.PubSub,
  render_errors: [formats: [json: PocketTransitWeb.Problem], layout: false],
  server: true

config :phoenix, :json_library, JSON

# From the same address.
config :pocket_transit, most_connections: 10

# Addresses and lines of people never go to the log.
config :phoenix, :logger, false

if config_env() == :test, do: import_config("test.exs")
