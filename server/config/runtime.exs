import Config

if config_env() == :prod do
  # LIVE_SOURCE_BELO_HORIZONTE is the address of the live buses of belo-horizonte.
  live_sources =
    for {"LIVE_SOURCE_" <> name, address} <- System.get_env(), address != "", into: %{} do
      {name |> String.downcase() |> String.replace("_", "-"), address}
    end

  config :logger, level: :info

  config :pocket_transit,
    cities: System.get_env("CITIES", "/cities"),
    live_sources: live_sources,
    most_connections: String.to_integer(System.get_env("MOST_CONNECTIONS", "10"))

  config :pocket_transit, PocketTransitWeb.Endpoint,
    http: [ip: {0, 0, 0, 0}, port: String.to_integer(System.get_env("PORT", "4080"))]
end
