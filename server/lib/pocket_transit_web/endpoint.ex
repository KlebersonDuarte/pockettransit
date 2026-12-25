defmodule PocketTransitWeb.Endpoint do
  use Phoenix.Endpoint, otp_app: :pocket_transit

  # Phones send no cookie and no account, so the origin of the page has nothing to protect.
  socket("/live", PocketTransitWeb.LiveSocket,
    longpoll: false,
    websocket: [
      path: "/",
      check_origin: false,
      serializer: [{PocketTransitWeb.QuietSerializer, "~> 2.0.0"}],
      connect_info: [:peer_data],
      max_frame_size: 4_096,
      timeout: 60_000
    ]
  )

  plug(PocketTransitWeb.RequestLimit)
  plug(Plug.Head)
  plug(PocketTransitWeb.Router)
end
