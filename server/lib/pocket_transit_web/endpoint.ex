defmodule PocketTransitWeb.Endpoint do
  use Phoenix.Endpoint, otp_app: :pocket_transit

  # Phones send no cookie and no account, so the origin of the page has nothing to protect.
  socket("/live", PocketTransitWeb.LiveSocket,
    longpoll: false,
    websocket: [
      check_origin: false,
      serializer: [{PocketTransitWeb.QuietSerializer, "~> 2.0.0"}],
      connect_info: [:peer_data, :x_headers],
      max_frame_size: 4_096,
      timeout: 60_000
    ]
  )

  plug(PocketTransitWeb.RequestLimit)
  plug(Plug.Head)
  plug(PocketTransitWeb.Router)

  # Phoenix writes any other version, which is text of the client, to the log.
  @impl Plug
  def call(%Plug.Conn{path_info: ["live" | _], query_string: query} = conn, _)
      when query != "vsn=2.0.0" do
    conn |> PocketTransitWeb.Problem.answer(400, "unknown_version") |> Plug.Conn.halt()
  end

  def call(conn, options), do: super(conn, options)
end
