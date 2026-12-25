defmodule PocketTransitWeb.Problem do
  @moduledoc "Errors in the format of RFC 9457."

  import Plug.Conn

  def answer(conn, status, code) do
    conn
    |> put_resp_content_type("application/problem+json")
    |> send_resp(status, JSON.encode!(body(status, code)))
  end

  def render(_template, %{status: 404}), do: body(404, "not_found")
  def render(_template, %{status: status}), do: body(status, "unexpected")

  defp body(status, code) do
    %{status: status, title: Plug.Conn.Status.reason_phrase(status), code: code}
  end
end
