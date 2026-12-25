defmodule PocketTransit.Live.FeedTest do
  use ExUnit.Case, async: true

  import PocketTransit.Buses

  alias PocketTransit.Live.Feed

  @area %{"south" => -20, "west" => -44, "north" => -19.8, "east" => -43.8}

  defp read(buses, at \\ now()), do: Feed.read(file(buses, at), @area, now())

  test "reads each bus with its line, trip and time" do
    {:ok, at, vehicles} = read([bus("1"), bus("2", %{line: "SC04A", at: now() - 50})])
    assert at == now()

    assert vehicles["1"] ==
             %{vehicle: "1", trip: "slow", line: "10", lat: -19.9, lon: -43.9, at: now()}

    assert %{line: "SC04A", at: at} = vehicles["2"]
    assert at == now() - 50
  end

  test "ignores only the buses that cannot be right" do
    wrong = [
      bus("north", %{lat: -10.0}),
      bus("east", %{lon: 43.9}),
      bus("nowhere", %{lat: 0.0, lon: 0.0}),
      bus("infinite", %{lat: :infinity}),
      bus("strange", %{lat: :nan}),
      bus("future", %{at: now() + 3_600}),
      bus("canceled", %{status: 3}),
      bus("line", %{line: "10:20"}),
      bus("long", %{line: String.duplicate("1", 13)}),
      bus("empty", %{trip: ""}),
      bus("id\n"),
      bus(String.duplicate("9", 65)),
      bus("no line", %{line: nil}),
      bus("no trip", %{trip: nil}),
      bus("no time", %{at: nil}),
      bus("no place", %{lat: nil}),
      %Feed.Entity{}
    ]

    assert {:ok, _, vehicles} = read(wrong ++ [bus("right")])
    assert Map.keys(vehicles) == ["right"]
  end

  test "keeps the newest position of a repeated bus" do
    newest = bus("1", %{lat: -19.85})
    {:ok, _, vehicles} = read([newest, bus("1", %{at: now() - 30})])
    assert vehicles["1"].lat == -19.85
  end

  test "a clock a little ahead counts as now" do
    {:ok, at, vehicles} = read([bus("1", %{at: now() + 20})], now() + 20)
    assert {at, vehicles["1"].at} == {now(), now()}
  end

  test "refuses a file without time, from the future or with too many buses" do
    assert read([bus("1")], nil) == :error
    assert read([bus("1")], now() + 3_600) == :error
    assert read(List.duplicate(bus("1"), 10_001)) == :error
  end

  test "never breaks with cut, changed or unrelated content" do
    whole = file([bus("1"), bus("2"), bus("3")])
    for text <- ["", "<html>down</html>", <<0>>, <<255, 255, 255>>], do: check(text)
    for length <- 0..byte_size(whole), do: whole |> binary_part(0, length) |> check()

    for position <- 0..(byte_size(whole) - 1), bit <- 0..7 do
      <<before::binary-size(^position), byte, rest::binary>> = whole
      check(<<before::binary, Bitwise.bxor(byte, Bitwise.bsl(1, bit)), rest::binary>>)
    end
  end

  defp check(bytes) do
    case Feed.read(bytes, @area, now()) do
      :error -> :ok
      {:ok, _, vehicles} -> assert is_binary(JSON.encode!(Map.values(vehicles)))
    end
  end
end
