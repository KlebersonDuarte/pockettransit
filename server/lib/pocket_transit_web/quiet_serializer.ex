defmodule PocketTransitWeb.QuietSerializer do
  @moduledoc "Ignores messages that cannot be read. A crash would write the watched lines to the log."

  @behaviour Phoenix.Socket.Serializer

  alias Phoenix.Socket.{Message, V2}

  @impl true
  defdelegate fastlane!(broadcast), to: V2.JSONSerializer

  @impl true
  defdelegate encode!(message), to: V2.JSONSerializer

  @impl true
  def decode!(content, options) do
    %Message{topic: topic, event: event} = message = V2.JSONSerializer.decode!(content, options)
    if is_binary(topic) and is_binary(event), do: message, else: nothing()
  rescue
    _ -> nothing()
  end

  defp nothing, do: %Message{topic: "phoenix", event: "heartbeat", payload: %{}}
end
