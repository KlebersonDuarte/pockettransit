defmodule PocketTransitWeb.CityController do
  use Phoenix.Controller, formats: [:json]

  import Plug.Conn

  alias PocketTransit.{Cities, Live}
  alias PocketTransitWeb.{Problem, Range}

  def health(conn, _), do: json(conn, %{status: "ok"})

  def index(conn, _) do
    json(conn, for(city <- Cities.all(), do: Map.put(city, :isLive, Live.city?(city.city))))
  end

  def manifest(conn, %{"city" => city}) do
    case Cities.manifest(city) do
      {:ok, text} ->
        tag = ~s("#{Base.encode16(:crypto.hash(:sha256, text), case: :lower)}")

        conn =
          conn |> put_resp_header("etag", tag) |> put_resp_header("cache-control", "no-cache")

        if tag in get_req_header(conn, "if-none-match") do
          send_resp(conn, 304, "")
        else
          conn |> put_resp_content_type("application/json") |> send_resp(200, text)
        end

      _ ->
        Problem.answer(conn, 404, "city_not_found")
    end
  end

  def file(conn, %{"city" => city, "version" => version, "file" => file}) do
    case Cities.file(city, version, file) do
      {:ok, path, size} -> send_part(conn, path, size)
      :error -> Problem.answer(conn, 404, "version_not_found")
    end
  end

  defp send_part(conn, path, size) do
    conn =
      conn
      |> put_resp_content_type("application/octet-stream", nil)
      |> put_resp_header("accept-ranges", "bytes")
      |> put_resp_header("cache-control", "public, max-age=31536000, immutable")

    case Range.read(get_req_header(conn, "range"), size) do
      :whole ->
        send_file(conn, 200, path)

      {first, last} ->
        conn
        |> put_resp_header("content-range", "bytes #{first}-#{last}/#{size}")
        |> send_file(206, path, first, last - first + 1)

      :outside ->
        conn
        |> put_resp_header("content-range", "bytes */#{size}")
        |> Problem.answer(416, "invalid_range")
    end
  end
end
