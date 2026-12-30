defmodule PocketTransitWeb.HttpTest do
  use ExUnit.Case

  @file_path "/v1/cities/vila/20260601-0a0b0c0d/timetable.ptk"

  setup do
    PocketTransitWeb.RequestCounter.forget()
    :ok
  end

  defp get(path, headers \\ []) do
    Req.get!("http://127.0.0.1:4099" <> path, headers: headers, retry: false, decode_body: false)
  end

  defp header(response, name), do: response |> Req.Response.get_header(name) |> List.first()

  test "tells that it is alive" do
    assert %{status: 200, body: ~s({"status":"ok"})} = get("/health")
  end

  test "lists the cities" do
    assert [city] = JSON.decode!(get("/v1/cities").body)
    assert %{"city" => "vila", "name" => "Vila Fictícia", "isLive" => false} = city
    assert %{"version" => "20260601-0a0b0c0d", "area" => %{"south" => -20}} = city
  end

  test "gives the manifest once" do
    first = get("/v1/cities/vila/manifest")
    assert first.body == File.read!("test/cities/vila/manifest")
    again = get("/v1/cities/vila/manifest", [{"if-none-match", header(first, "etag")}])
    assert {again.status, again.body} == {304, ""}
    assert get("/v1/cities/vila/manifest", [{"if-none-match", "\"old\""}]).status == 200
  end

  test "continues a download from any byte" do
    whole = get(@file_path)
    assert {whole.status, whole.body} == {200, "0123456789"}
    assert header(whole, "accept-ranges") == "bytes"

    for {range, body, sent} <- [
          {"bytes=4-", "456789", "bytes 4-9/10"},
          {"bytes=0-0", "0", "bytes 0-0/10"},
          {"bytes=8-99", "89", "bytes 8-9/10"}
        ] do
      part = get(@file_path, [{"range", range}])
      assert {part.status, part.body, header(part, "content-range")} == {206, body, sent}
    end

    for range <- ["bytes=10-", "bytes=5-4"] do
      outside = get(@file_path, [{"range", range}])
      assert {outside.status, header(outside, "content-range")} == {416, "bytes */10"}
    end

    for range <- ["bytes=1-2,4-5", "lines=1-2", "bytes=a-"] do
      assert get(@file_path, [{"range", range}]).status == 200
    end
  end

  test "says what was not found, and never leaves the folder of the cities" do
    for {path, code} <- [
          {"/v1/cities/outra/manifest", "city_not_found"},
          {"/v1/cities/..%2Fcities%2Fvila/manifest", "city_not_found"},
          {"/v1/cities/vila%00/manifest", "city_not_found"},
          {"/v1/cities/vila/20250101-00000000/timetable.ptk", "version_not_found"},
          {"/v1/cities/vila/20260601-0a0b0c0d/other", "version_not_found"},
          {"/v1/cities/vila/20260601-0a0b0c0d/..%2F..%2Fmanifest", "version_not_found"},
          {"/v1/cities/vila/%2e%2e/timetable.ptk", "version_not_found"},
          {"/v1/cities/%FF/manifest", nil},
          {"/other", "not_found"}
        ] do
      answer = get(path)
      assert answer.status in [400, 404], path
      if code, do: assert(JSON.decode!(answer.body)["code"] == code, path)
    end

    assert header(get("/v1/cities/outra/manifest"), "content-type") =~ "application/problem+json"
  end

  test "limits the requests of one address, but not the health check" do
    statuses = for _ <- 1..125, do: get("/v1/cities").status
    assert Enum.frequencies(statuses) == %{200 => 120, 429 => 5}
    assert header(get("/v1/cities"), "retry-after") == "60"
    assert get("/health").status == 200
  end

  test "counts the people behind a known proxy, and never believes anybody else" do
    ask = fn forwarded -> get("/v1/cities", [{"x-forwarded-for", forwarded}]).status end
    assert for(n <- 1..121, do: ask.("203.0.113.#{n}")) |> List.last() == 429

    PocketTransitWeb.RequestCounter.forget()
    Application.put_env(:pocket_transit, :trusted_proxies, [{127, 0, 0, 1}])
    on_exit(fn -> Application.put_env(:pocket_transit, :trusted_proxies, []) end)
    assert for(n <- 1..121, do: ask.("203.0.113.#{n}, 203.0.113.7")) |> List.last() == 429
    assert ask.("203.0.113.8") == 200
    assert ask.("not an address") == 200

    assert for(n <- 1..121, do: ask.("2001:db8::#{n}")) |> List.last() == 429
    assert ask.("2001:db8:0:1::1") == 200
  end

  test "believes only the line that the proxy added" do
    Application.put_env(:pocket_transit, :trusted_proxies, [{127, 0, 0, 1}])
    on_exit(fn -> Application.put_env(:pocket_transit, :trusted_proxies, []) end)
    lines = [{"x-forwarded-for", "203.0.113.1, 203.0.113.2"}, {"x-forwarded-for", "203.0.113.7"}]
    assert PocketTransitWeb.ClientAddress.of({127, 0, 0, 1}, lines) == {203, 0, 113, 7}
    broken = [{"x-forwarded-for", <<0xFF>>}]
    assert PocketTransitWeb.ClientAddress.of({127, 0, 0, 1}, broken) == {127, 0, 0, 1}
    assert PocketTransitWeb.ClientAddress.of({127, 0, 0, 1}, []) == {127, 0, 0, 1}
  end
end
