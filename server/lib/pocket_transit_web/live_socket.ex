defmodule PocketTransitWeb.LiveSocket do
  use Phoenix.Socket, log: false

  alias PocketTransitWeb.Limits

  @most_connections 10

  channel("*", PocketTransitWeb.LineChannel)

  @impl true
  def connect(_params, socket, %{peer_data: %{address: address}}) do
    case Limits.enter({:address, address}, @most_connections) do
      :ok -> {:ok, socket}
      :full -> :error
    end
  end

  @impl true
  def id(_socket), do: nil
end
