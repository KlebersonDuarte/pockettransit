defmodule PocketTransitWeb.LineChannel do
  use Phoenix.Channel, log_join: false, log_handle_in: false

  alias PocketTransit.Live
  alias PocketTransitWeb.Limits

  @most_lines 8

  @impl true
  def join("line:" <> topic, _params, socket) do
    with [city, line] <- String.split(topic, ":", parts: 2),
         {:city, true} <- {:city, Live.city?(city)},
         true <- Live.line?(line),
         :ok <- Limits.enter({:connection, socket.transport_pid}, @most_lines) do
      send(self(), {:watch, city, line})
      {:ok, socket}
    else
      {:city, false} -> {:error, %{reason: "city_not_found"}}
      :full -> {:error, %{reason: "too_many_lines"}}
      _ -> {:error, %{reason: "line_not_found"}}
    end
  end

  def join(_topic, _params, _socket), do: {:error, %{reason: "line_not_found"}}

  # After joining, so that no change is lost between the snapshot and the first message.
  @impl true
  def handle_info({:watch, city, line}, socket) do
    Live.watch(city, line, &push(socket, "snapshot", &1))
    {:noreply, socket}
  end

  @impl true
  def handle_in(_event, _message, socket), do: {:noreply, socket}
end
