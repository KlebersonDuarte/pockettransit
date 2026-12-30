defmodule PocketTransit.Live.Source do
  @moduledoc "Keeps the last positions of a city, and reads new ones only while somebody watches."

  use GenServer

  alias PocketTransit.{Cities, Live}
  alias PocketTransit.Live.{Feed, Readings, Sources}
  alias PocketTransitWeb.Endpoint

  @interval 30_000
  @longest_reading 20_000
  @most_memory %{size: div(64 * 1024 * 1024, 8), kill: true, error_logger: false}
  @oldest_seconds 300
  @fresh_seconds 120

  def start_link(options) do
    city = Keyword.fetch!(options, :city)
    GenServer.start_link(__MODULE__, options, name: {:via, Registry, {Sources, city}})
  end

  def child_spec(options), do: %{super(options) | id: {__MODULE__, options[:city]}}

  def snapshot(city, line, give) do
    GenServer.call({:via, Registry, {Sources, city}}, {:snapshot, line, give})
  end

  @impl true
  def init(options) do
    state = %{
      city: Keyword.fetch!(options, :city),
      read: Keyword.fetch!(options, :read),
      clock: Keyword.get(options, :clock, fn -> System.os_time(:second) end),
      interval: Keyword.get(options, :interval, @interval),
      longest_reading: Keyword.get(options, :longest_reading, @longest_reading),
      vehicles: %{},
      read_at: nil,
      status: nil,
      reading: nil,
      timer: nil
    }

    {:ok, state, {:continue, :read_if_watched}}
  end

  @impl true
  def handle_continue(:read_if_watched, state), do: {:noreply, read_if_watched(state)}

  @impl true
  def handle_call({:snapshot, line, give}, _from, state) do
    recent = forget_old(state).vehicles
    vehicles = for {_, %{line: ^line} = vehicle} <- recent, do: public(vehicle)

    give.(%{
      now: state.clock.(),
      vehicles: vehicles,
      status: state.status,
      readAt: state.read_at
    })

    {:reply, :ok, if(state.timer, do: state, else: read_if_watched(state))}
  end

  @impl true
  def handle_info(:tick, state), do: {:noreply, read_if_watched(state)}

  def handle_info({reference, answer}, %{reading: %Task{ref: reference}} = state) do
    Process.demonitor(reference, [:flush])
    {:noreply, finish(state, answer)}
  end

  def handle_info({:DOWN, reference, _, _, _}, %{reading: %Task{ref: reference}} = state) do
    {:noreply, finish(state, :error)}
  end

  def handle_info({:too_long, reference}, %{reading: %Task{ref: reference} = task} = state) do
    Task.shutdown(task, :brutal_kill)
    {:noreply, finish(state, :error)}
  end

  def handle_info(_, state), do: {:noreply, state}

  # The timer stays set while somebody watches, so a new listener never causes an extra reading.
  defp read_if_watched(state) do
    cond do
      MapSet.size(Live.watched_lines(state.city)) == 0 -> %{state | timer: nil}
      state.reading -> %{state | timer: next_tick(state)}
      true -> %{start_reading(state) | timer: next_tick(state)}
    end
  end

  defp next_tick(state), do: Process.send_after(self(), :tick, state.interval)

  defp start_reading(state) do
    %{read: read, clock: clock, city: city} = state

    task =
      Task.Supervisor.async_nolink(Readings, fn ->
        Process.flag(:max_heap_size, @most_memory)

        with %{area: area} <- Cities.describe(city),
             {:ok, bytes} <- read.() do
          Feed.read(bytes, area, clock.())
        else
          _ -> :error
        end
      end)

    Process.send_after(self(), {:too_long, task.ref}, state.longest_reading)
    %{state | reading: task}
  end

  defp finish(state, answer) do
    before = state.vehicles

    state =
      case answer do
        {:ok, at, vehicles} when at >= state.read_at or state.read_at == nil ->
          %{state | vehicles: newest(vehicles, before), read_at: at}

        _ ->
          state
      end

    state = forget_old(%{state | reading: nil})
    lines = Live.watched_lines(state.city)
    tell_changes(state, before, lines)
    tell_status(state, lines)
  end

  defp newest(vehicles, before) do
    Map.new(vehicles, fn {id, vehicle} ->
      known = before[id]
      {id, if(known && known.at > vehicle.at, do: known, else: vehicle)}
    end)
  end

  defp forget_old(state) do
    oldest = state.clock.() - @oldest_seconds
    %{state | vehicles: Map.filter(state.vehicles, fn {_, vehicle} -> vehicle.at >= oldest end)}
  end

  defp tell_changes(state, before, lines) do
    moved = for {id, vehicle} <- state.vehicles, before[id] != vehicle, do: vehicle

    gone =
      for {id, vehicle} <- before, state.vehicles[id][:line] != vehicle.line, do: vehicle

    moved = Enum.group_by(moved, & &1.line, &public/1)
    gone = Enum.group_by(gone, & &1.line, & &1.vehicle)

    for line <- lines, moved[line] || gone[line] do
      tell(state, line, "changes", %{vehicles: moved[line] || [], removed: gone[line] || []})
    end
  end

  defp tell_status(state, lines) do
    age = state.read_at && state.clock.() - state.read_at

    status =
      cond do
        age == nil or age > @oldest_seconds -> :unavailable
        age > @fresh_seconds -> :stale
        true -> :fresh
      end

    if status != state.status do
      for line <- lines do
        tell(state, line, "source_status", %{status: status, readAt: state.read_at})
      end
    end

    %{state | status: status}
  end

  defp tell(state, line, event, message) do
    message = Map.put(message, :now, state.clock.())
    Endpoint.broadcast(Live.topic(state.city, line), event, message)
  end

  defp public(vehicle), do: Map.delete(vehicle, :line)
end
