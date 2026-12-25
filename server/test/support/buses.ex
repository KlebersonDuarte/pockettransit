defmodule PocketTransit.Buses do
  @moduledoc "Invented live files."

  alias PocketTransit.Live.Feed

  @now 1_780_000_000

  def now, do: @now

  def bus(id, changes \\ %{}) do
    bus =
      Map.merge(%{line: "10", trip: "slow", lat: -19.9, lon: -43.9, at: @now, status: 0}, changes)

    %Feed.Entity{
      vehicle: %Feed.VehiclePosition{
        trip: %Feed.Trip{trip_id: bus.trip, route_id: bus.line, schedule_relationship: bus.status},
        position: %Feed.Position{latitude: bus.lat, longitude: bus.lon},
        timestamp: bus.at,
        vehicle: %Feed.Vehicle{id: id}
      }
    }
  end

  def file(buses, at \\ @now) do
    Feed.Message.encode(%Feed.Message{header: %Feed.Header{timestamp: at}, entity: buses})
  end
end
