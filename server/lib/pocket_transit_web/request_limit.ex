defmodule PocketTransitWeb.RequestLimit do
  @behaviour Plug

  import Plug.Conn

  alias PocketTransitWeb.{Problem, RequestCounter}

  @most_requests 120

  @impl true
  def init(options), do: options

  @impl true
  def call(%Plug.Conn{request_path: "/health"} = conn, _), do: conn

  def call(conn, _) do
    if RequestCounter.count(conn.remote_ip) > @most_requests do
      conn
      |> put_resp_header("retry-after", "60")
      |> Problem.answer(429, "too_many_requests")
      |> halt()
    else
      conn
    end
  end
end
