import Config

config :logger, level: :warning

config :pocket_transit,
  cities: "test/cities",
  live_sources: %{}

config :pocket_transit, PocketTransitWeb.Endpoint, http: [ip: {127, 0, 0, 1}, port: 4099]
