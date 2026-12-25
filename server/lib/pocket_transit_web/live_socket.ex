defmodule PocketTransitWeb.LiveSocket do
  use Phoenix.Socket, log: false

  alias PocketTransitWeb.{ClientAddress, Limits}

  channel("*", PocketTransitWeb.LineChannel)

  @impl true
  def connect(_params, socket, %{peer_data: %{address: peer}, x_headers: headers}) do
    address = ClientAddress.of(peer, headers)
    most = Application.fetch_env!(:pocket_transit, :most_connections)

    case Limits.enter({:address, address}, most) do
      :ok -> {:ok, socket}
      :full -> :error
    end
  end

  @impl true
  def id(_socket), do: nil
end
