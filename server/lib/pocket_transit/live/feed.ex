defmodule PocketTransit.Live.Feed do
  @moduledoc "The part of the GTFS-Realtime format that describes where the buses are."

  defmodule Header do
    use Protobuf, syntax: :proto2
    field(:timestamp, 3, optional: true, type: :uint64)
  end

  defmodule Trip do
    use Protobuf, syntax: :proto2
    field(:trip_id, 1, optional: true, type: :string)
    field(:schedule_relationship, 4, optional: true, type: :int32)
    field(:route_id, 5, optional: true, type: :string)
  end

  defmodule Position do
    use Protobuf, syntax: :proto2
    field(:latitude, 1, optional: true, type: :float)
    field(:longitude, 2, optional: true, type: :float)
  end

  defmodule Vehicle do
    use Protobuf, syntax: :proto2
    field(:id, 1, optional: true, type: :string)
  end

  defmodule VehiclePosition do
    use Protobuf, syntax: :proto2
    field(:trip, 1, optional: true, type: Trip)
    field(:position, 2, optional: true, type: Position)
    field(:timestamp, 5, optional: true, type: :uint64)
    field(:vehicle, 8, optional: true, type: Vehicle)
  end

  defmodule Entity do
    use Protobuf, syntax: :proto2
    field(:vehicle, 4, optional: true, type: VehiclePosition)
  end

  defmodule Message do
    use Protobuf, syntax: :proto2
    field(:header, 1, optional: true, type: Header)
    field(:entity, 2, repeated: true, type: Entity)
  end

  alias PocketTransit.Live

  @canceled 3
  @future_seconds 60
  @most_vehicles 10_000

  @doc "Reads what can be trusted, or nothing. The content comes from outside."
  def read(bytes, area, now) do
    with {:ok, %Message{header: %Header{timestamp: at}, entity: entities}} <- decode(bytes),
         true <- is_integer(at) and at <= now + @future_seconds,
         true <- length(entities) <= @most_vehicles do
      vehicles =
        entities
        |> Enum.flat_map(&List.wrap(vehicle(&1.vehicle, area, now)))
        |> Enum.sort_by(& &1.at)
        |> Map.new(&{&1.vehicle, &1})

      {:ok, min(at, now), vehicles}
    else
      _ -> :error
    end
  end

  defp decode(bytes) do
    {:ok, Message.decode(bytes)}
  rescue
    _ -> :error
  end

  defp vehicle(
         %VehiclePosition{
           trip: %Trip{trip_id: trip, route_id: line, schedule_relationship: relationship},
           position: %Position{latitude: lat, longitude: lon},
           timestamp: at,
           vehicle: %Vehicle{id: id}
         },
         area,
         now
       )
       when relationship != @canceled and is_float(lat) and is_float(lon) and is_integer(at) and
              is_binary(trip) and is_binary(line) and is_binary(id) do
    inside? =
      lat >= area["south"] and lat <= area["north"] and
        lon >= area["west"] and lon <= area["east"]

    if inside? and at <= now + @future_seconds and Live.line?(line) and code?(trip) and code?(id) do
      %{
        vehicle: id,
        trip: trip,
        line: line,
        lat: Float.round(lat, 5),
        lon: Float.round(lon, 5),
        at: min(at, now)
      }
    end
  end

  defp vehicle(_, _, _), do: nil

  defp code?(text), do: text =~ ~r/\A[ -~]{1,64}\z/
end
