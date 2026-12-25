defmodule PocketTransit.Live.DownloadTest do
  use ExUnit.Case, async: true

  alias PocketTransit.Live.Download

  defp serve(answer) do
    server =
      start_supervised!(
        {Bandit, plug: fn conn, _ -> answer.(conn) end, port: 0, startup_log: false}
      )

    {:ok, {_, port}} = ThousandIsland.listener_info(server)
    "http://127.0.0.1:#{port}/vehicles"
  end

  test "reads a whole answer, in pieces or not" do
    address =
      serve(fn conn ->
        conn = Plug.Conn.send_chunked(conn, 200)
        {:ok, conn} = Plug.Conn.chunk(conn, "first ")
        {:ok, conn} = Plug.Conn.chunk(conn, "second")
        conn
      end)

    assert Download.read(address) == {:ok, "first second"}
  end

  test "stops an answer that never ends" do
    piece = String.duplicate("0", 1024 * 1024)

    address =
      serve(fn conn ->
        conn = Plug.Conn.send_chunked(conn, 200)

        Enum.reduce_while(1..200, conn, fn _, conn ->
          case Plug.Conn.chunk(conn, piece) do
            {:ok, conn} -> {:cont, conn}
            {:error, _} -> {:halt, conn}
          end
        end)
      end)

    assert Download.read(address) == :error
  end

  test "refuses errors, redirects, empty answers and nobody" do
    address =
      serve(fn conn ->
        case conn.query_string do
          "empty" ->
            Plug.Conn.send_resp(conn, 200, "")

          "moved" ->
            conn |> Plug.Conn.put_resp_header("location", "/") |> Plug.Conn.send_resp(302, "x")

          _ ->
            Plug.Conn.send_resp(conn, 500, "broken")
        end
      end)

    for path <- ["?empty", "?moved", "?error"],
        do: assert(Download.read(address <> path) == :error)

    assert Download.read("http://127.0.0.1:1/") == :error
  end
end
