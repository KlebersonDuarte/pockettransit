defmodule PocketTransit.Application do
  use Application

  alias PocketTransit.Live

  @impl true
  def start(_type, _args) do
    children =
      [
        {Phoenix.PubSub, name: PocketTransit.PubSub},
        {Registry, keys: :duplicate, name: Live.Watchers},
        {Registry, keys: :unique, name: Live.Sources},
        {Registry, keys: :duplicate, name: PocketTransitWeb.Limits},
        {Task.Supervisor, name: Live.Readings},
        PocketTransitWeb.RequestCounter
      ] ++ sources() ++ [PocketTransitWeb.Endpoint]

    Supervisor.start_link(children, strategy: :one_for_one, name: PocketTransit.Supervisor)
  end

  defp sources do
    for {city, address} <- Application.fetch_env!(:pocket_transit, :live_sources) do
      {Live.Source, city: city, read: fn -> Live.Download.read(address) end}
    end
  end
end
