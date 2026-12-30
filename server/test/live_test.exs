defmodule PocketTransit.LiveTest do
  use ExUnit.Case

  import ExUnit.CaptureLog
  import PocketTransit.Buses

  alias PocketTransit.{Live, Phone}

  @topic "line:vila:10"

  setup context do
    wait_for_nobody()

    start = fn -> %{clock: now(), answer: {:ok, file([])}, readings: 0} end
    world = start_supervised!({Agent, start})

    read = fn ->
      try do
        answer = Agent.get_and_update(world, &{&1.answer, %{&1 | readings: &1.readings + 1}})
        if is_function(answer), do: answer.(), else: answer
      catch
        :exit, _ -> :error
      end
    end

    options = [
      city: "vila",
      read: read,
      clock: fn -> Agent.get(world, & &1.clock) end,
      interval: 40,
      longest_reading: context[:longest_reading] || 100
    ]

    source = start_supervised!({Live.Source, options})
    %{world: world, source: source}
  end

  defp wait_for_nobody do
    if Registry.count(Live.Watchers) + Registry.count(PocketTransitWeb.Limits) > 0 do
      Process.sleep(5)
      wait_for_nobody()
    end
  end

  defp publish(world, buses, at \\ now()) do
    Agent.update(world, &%{&1 | clock: at, answer: {:ok, file(buses, at)}})
  end

  defp watch(topic \\ @topic) do
    {:ok, phone} = Phone.connect()
    phone = Phone.join(phone, topic)
    {:ok, ^topic, %{"status" => "ok"}, phone} = Phone.hear(phone, "phx_reply")
    {:ok, ^topic, snapshot, phone} = Phone.hear(phone, "snapshot")
    {snapshot, phone}
  end

  defp readings(world), do: Agent.get(world, & &1.readings)

  test "shows, moves and removes the buses of one line", %{world: world} do
    publish(world, [bus("1"), bus("2", %{line: "20"})])
    {snapshot, phone} = watch()
    assert %{"vehicles" => [], "status" => nil, "now" => now} = snapshot
    assert now == now()

    {:ok, _, changes, phone} = Phone.hear(phone, "changes")
    assert %{"vehicles" => [%{"vehicle" => "1"} = bus], "removed" => []} = changes

    assert bus == %{
             "vehicle" => "1",
             "trip" => "slow",
             "lat" => -19.9,
             "lon" => -43.9,
             "at" => now()
           }

    {:ok, _, %{"status" => "fresh"}, phone} = Phone.hear(phone, "source_status")

    publish(world, [bus("1", %{lat: -19.85, at: now() + 30})], now() + 30)
    {:ok, _, %{"vehicles" => [%{"lat" => -19.85}]}, phone} = Phone.hear(phone, "changes")

    publish(world, [bus("1", %{line: "20", at: now() + 60})], now() + 60)
    {:ok, _, %{"vehicles" => [], "removed" => ["1"]}, phone} = Phone.hear(phone, "changes")

    assert {:silence, _} = Phone.hear(phone, "changes", 150)
    {%{"vehicles" => [%{"vehicle" => "1"}], "status" => "fresh"}, _} = watch("line:vila:20")
  end

  test "reads the source only while somebody watches, and once for all", %{world: world} do
    Process.sleep(120)
    assert readings(world) == 0

    phones = for _ <- 1..5, do: elem(watch(), 1)
    Process.sleep(200)
    assert readings(world) in 3..8

    Enum.each(phones, &Phone.leave/1)
    Process.sleep(100)
    before = readings(world)
    Process.sleep(200)
    assert readings(world) == before

    watch()
    Process.sleep(60)
    assert readings(world) > before
  end

  test "keeps the last positions when the source fails, until they are old", %{world: world} do
    publish(world, [bus("1")])
    {_, phone} = watch()
    {:ok, _, %{"vehicles" => [_]}, phone} = Phone.hear(phone, "changes")
    {:ok, _, %{"status" => "fresh"}, phone} = Phone.hear(phone, "source_status")

    for answer <- [
          :error,
          {:ok, "<html>"},
          fn -> raise "broken" end,
          fn -> Process.sleep(5_000) end
        ] do
      capture_log(fn ->
        Agent.update(world, &%{&1 | answer: answer})
        Process.sleep(180)
      end)

      {%{"vehicles" => [%{"vehicle" => "1"}], "status" => "fresh"}, other} = watch()
      Phone.leave(other)
    end

    Agent.update(world, &%{&1 | answer: :error, clock: now() + 200})

    {:ok, _, %{"status" => "stale", "readAt" => read_at}, phone} =
      Phone.hear(phone, "source_status")

    assert read_at == now()

    Agent.update(world, &%{&1 | clock: now() + 301})
    {:ok, _, %{"removed" => ["1"], "vehicles" => []}, phone} = Phone.hear(phone, "changes")
    {:ok, _, %{"status" => "unavailable"}, phone} = Phone.hear(phone, "source_status")

    publish(world, [bus("1", %{at: now() + 400})], now() + 400)
    {:ok, _, %{"vehicles" => [_]}, phone} = Phone.hear(phone, "changes")
    {:ok, _, %{"status" => "fresh"}, _} = Phone.hear(phone, "source_status")
  end

  @tag longest_reading: 10_000
  test "a file that fills the memory only stops its own reading", %{world: world} do
    unknown = :binary.copy(<<120, 1>>, 2_500_000)
    Agent.update(world, &%{&1 | answer: {:ok, file([bus("1")]) <> unknown}})
    {_, phone} = watch()
    {:ok, _, %{"status" => "unavailable"}, phone} = Phone.hear(phone, "source_status")

    publish(world, for(id <- 1..10_000, do: bus("#{id}", %{line: "20"})))
    {:ok, _, %{"status" => "fresh"}, _} = Phone.hear(phone, "source_status")
  end

  test "an old file does not look new", %{world: world} do
    publish(world, [bus("1"), bus("2", %{at: now() - 299})])
    {_, phone} = watch()
    {:ok, _, %{"vehicles" => [_, _]}, phone} = Phone.hear(phone, "changes")
    Agent.update(world, &%{&1 | clock: now() + 150})
    {:ok, _, %{"removed" => ["2"]}, phone} = Phone.hear(phone, "changes")
    {:ok, _, %{"status" => "fresh"}, phone} = Phone.hear(phone, "source_status")
    {:ok, _, %{"status" => "stale"}, _} = Phone.hear(phone, "source_status")
  end

  test "a late copy of the source never moves a bus back", %{world: world} do
    publish(world, [bus("1", %{lat: -19.85}), bus("2")])
    {_, phone} = watch()
    {:ok, _, %{"vehicles" => [_, _]}, phone} = Phone.hear(phone, "changes")

    late = file([bus("1", %{at: now() - 95})], now() - 90)
    Agent.update(world, &%{&1 | answer: {:ok, late}})
    assert {:silence, phone} = Phone.hear(phone, "changes", 150)

    mixed =
      file([bus("1", %{at: now() - 95}), bus("2", %{lat: -19.86, at: now() + 1})], now() + 1)

    Agent.update(world, &%{&1 | answer: {:ok, mixed}, clock: now() + 1})
    {:ok, _, %{"vehicles" => [%{"vehicle" => "2"}]}, _} = Phone.hear(phone, "changes")

    {%{"vehicles" => vehicles}, _} = watch()
    assert %{"lat" => -19.85} = Enum.find(vehicles, &(&1["vehicle"] == "1"))
  end

  test "the same process gives the first positions and the changes", %{source: source} do
    test = self()
    Live.watch("vila", "10", fn answer -> send(test, {self(), answer}) end)
    assert_received {^source, %{vehicles: []}}
  end

  test "somebody who arrives does not hide a removal from the others", %{world: world} do
    publish(world, [bus("1"), bus("2", %{at: now() - 250})])
    {_, phone} = watch()
    {:ok, _, %{"vehicles" => [_, _]}, phone} = Phone.hear(phone, "changes")

    Agent.update(world, &%{&1 | answer: fn -> Process.sleep(60) end, clock: now() + 60})
    {%{"vehicles" => [%{"vehicle" => "1"}]}, _} = watch()
    {:ok, _, %{"removed" => ["2"]}, _} = Phone.hear(phone, "changes")
  end

  test "phones keep receiving after the source process starts again", context do
    publish(context.world, [bus("1")])
    {_, phone} = watch()
    {:ok, _, _, phone} = Phone.hear(phone, "changes")

    Process.exit(context.source, :kill)
    {:ok, _, %{"vehicles" => [%{"vehicle" => "1"}]}, _} = Phone.hear(phone, "changes")
  end

  test "refuses unknown cities, false lines and too many lines" do
    {:ok, phone} = Phone.connect()

    phone =
      for {topic, reason} <- [
            {"line:outra:10", "city_not_found"},
            {"line:vila", "line_not_found"},
            {"line:vila:", "line_not_found"},
            {"line:vila:10:20", "line_not_found"},
            {"line:vila:" <> String.duplicate("1", 13), "line_not_found"},
            {"other", "line_not_found"}
          ],
          reduce: phone do
        phone ->
          phone = Phone.join(phone, topic)
          {:ok, ^topic, answer, phone} = Phone.hear(phone, "phx_reply")
          assert %{"status" => "error", "response" => %{"reason" => ^reason}} = answer
          phone
      end

    {answers, _} =
      Enum.map_reduce(1..9, phone, fn line, phone ->
        phone = Phone.join(phone, "line:vila:#{line}", "#{line}")
        {:ok, _, answer, phone} = Phone.hear(phone, "phx_reply")
        {answer["status"], phone}
      end)

    assert Enum.frequencies(answers) == %{"ok" => 8, "error" => 1}
  end

  test "limits the connections of one address and frees them" do
    phones = for _ <- 1..10, do: elem(watch(), 1)
    assert Phone.connect() == {:error, 403}
    phones |> hd() |> Phone.leave()
    Process.sleep(50)
    assert {:ok, _} = Phone.connect()
  end

  test "survives messages that the application never sends", %{world: world} do
    publish(world, [bus("1")])
    {_, phone} = watch()
    {:ok, _, _, phone} = Phone.hear(phone, "changes")
    phone = Phone.say(phone, ["1", "2", @topic, "anything", %{"a" => 1}])
    phone = Phone.say(phone, [nil, "3", "phoenix", "heartbeat", %{}])
    {:ok, "phoenix", %{"status" => "ok"}, phone} = Phone.hear(phone, "phx_reply")

    phone =
      for text <- ["not json", "{}", "[1]", "[1,2,3,4,5]"], reduce: phone do
        phone -> Phone.write(phone, {:text, text})
      end

    phone = Phone.write(phone, {:binary, <<1, 2, 3>>})
    publish(world, [bus("1", %{lat: -19.85})])
    {:ok, _, %{"vehicles" => [%{"lat" => -19.85}]}, phone} = Phone.hear(phone, "changes")

    capture_log(fn ->
      large = {:text, String.duplicate("a", 5_000)}
      assert {:closed, _} = phone |> Phone.write(large) |> Phone.hear("never")
    end)

    pieces =
      capture_log(fn ->
        {_, phone} = watch()
        assert {:closed, _} = phone |> Phone.write_pieces(3, 3_000) |> Phone.hear("never")
      end)

    refute pieces =~ "aaaa"
    assert {_, _} = watch()
  end

  test "never writes an address or a line to the log", %{world: world} do
    publish(world, [bus("1", %{line: "8207"})])
    level = Logger.level()
    Logger.configure(level: :debug)
    on_exit(fn -> Logger.configure(level: level) end)

    log =
      capture_log(fn ->
        {_, phone} = watch("line:vila:8207")
        {:ok, _, _, phone} = Phone.hear(phone, "changes")
        phone = Phone.join(phone, "line:outra:8207", "2")
        {:ok, _, _, phone} = Phone.hear(phone, "phx_reply")
        phone = Phone.join(phone, "8207", "3")
        {:ok, _, _, phone} = Phone.hear(phone, "phx_reply")
        Req.get!("http://127.0.0.1:4099/v1/cities/8207/manifest", retry: false)
        Req.get!("http://127.0.0.1:4099/8207", retry: false)

        for query <- ["vsn=8207", "vsn=3.0.0-8207", "vsn[a]=8207", "vsn=2.0.0&a=8207", "8207=%ff"] do
          address = "http://127.0.0.1:4099/live/websocket?" <> query
          assert Req.get!(address, retry: false).status == 400
        end

        phone |> Phone.write({:text, "8207"}) |> Phone.leave()
        {_, large} = watch("line:vila:8207")
        frame = {:text, String.duplicate("8207", 2_000)}
        assert {:closed, _} = large |> Phone.write(frame) |> Phone.hear("never")
        {_, broken} = watch("line:vila:8207")
        frame = {:text, "8207" <> <<255>>}
        assert {:closed, _} = broken |> Phone.write(frame) |> Phone.hear("never")
        {_, gone} = watch("line:vila:8207")
        Phone.leave(gone)
        Process.sleep(100)
      end)

    refute log =~ "8207"
    refute log =~ "127.0.0.1"
    refute log =~ "127, 0, 0, 1"
  end
end
