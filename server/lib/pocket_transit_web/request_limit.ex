defmodule PocketTransitWeb.RequestLimit do
  @behaviour Plug

  import Plug.Conn

  alias PocketTransitWeb.{ClientAddress, Problem, RequestCounter}

  @most_requests 120

  @impl true
  def init(options), do: options

  @impl true
  def call(%Plug.Conn{request_path: "/health"} = conn, _), do: conn

  def call(conn, _) do
    address = ClientAddress.of(conn.remote_ip, conn.req_headers)

    if RequestCounter.count(address) > @most_requests do
      conn
      |> put_resp_header("retry-after", "60")
      |> Problem.answer(429, "too_many_requests")
      |> halt()
    else
      conn
    end
  end
end
