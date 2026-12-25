defmodule PocketTransitWeb.RequestCounter do
  @moduledoc "Requests of each address in the current minute, only in memory."

  use GenServer

  @minute 60_000

  def start_link(_), do: GenServer.start_link(__MODULE__, nil, name: __MODULE__)

  def count(address), do: :ets.update_counter(__MODULE__, address, 1, {address, 0})

  def forget, do: :ets.delete_all_objects(__MODULE__)

  @impl true
  def init(_) do
    :ets.new(__MODULE__, [:named_table, :public, write_concurrency: true])
    :timer.send_interval(@minute, :forget)
    {:ok, nil}
  end

  @impl true
  def handle_info(:forget, state) do
    forget()
    {:noreply, state}
  end
end
