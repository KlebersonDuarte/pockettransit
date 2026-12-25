defmodule PocketTransit.Phone do
  @moduledoc "A real WebSocket connection that speaks as the application does."

  alias Mint.{HTTP, WebSocket}

  defstruct [:connection, :socket, :reference, messages: []]

  def connect(port \\ 4099) do
    {:ok, connection} = HTTP.connect(:http, "127.0.0.1", port, protocols: [:http1])

    {:ok, connection, reference} =
      WebSocket.upgrade(:ws, connection, "/live/websocket?vsn=2.0.0", [])

    upgrade(connection, reference, [])
  end

  defp upgrade(connection, reference, seen) do
    socket = HTTP.get_socket(connection)

    receive do
      message when elem(message, 0) in [:tcp, :tcp_closed] and elem(message, 1) == socket ->
        {:ok, connection, answers} = WebSocket.stream(connection, message)
        seen = seen ++ answers

        if {:done, reference} in seen do
          {:status, _, status} = List.keyfind(seen, :status, 0)
          {:headers, _, headers} = List.keyfind(seen, :headers, 0)
          open(connection, reference, status, headers)
        else
          upgrade(connection, reference, seen)
        end
    after
      2_000 -> {:error, :timeout}
    end
  end

  defp open(connection, reference, 101, headers) do
    {:ok, connection, socket} = WebSocket.new(connection, reference, 101, headers)
    {:ok, %__MODULE__{connection: connection, socket: socket, reference: reference}}
  end

  defp open(connection, _, status, _) do
    HTTP.close(connection)
    {:error, status}
  end

  def join(phone, topic, reference \\ "1") do
    say(phone, [reference, reference, topic, "phx_join", %{}])
  end

  def say(phone, message), do: write(phone, {:text, JSON.encode!(message)})

  def write(phone, frame) do
    {:ok, socket, bytes} = WebSocket.encode(phone.socket, frame)
    {:ok, connection} = WebSocket.stream_request_body(phone.connection, phone.reference, bytes)
    %{phone | socket: socket, connection: connection}
  end

  @doc "One text message in many frames, which the client library cannot write."
  def write_pieces(phone, count, bytes) do
    socket = HTTP.get_socket(phone.connection)

    for piece <- 1..count do
      first = if piece == 1, do: 1, else: 0
      last = if piece == count, do: 0x80, else: 0
      content = String.duplicate(<<0>>, bytes)
      :gen_tcp.send(socket, [<<last + first, 0x80 + 126, bytes::16, "aaaa">>, content])
    end

    phone
  end

  @doc "Waits for the next message of an event and returns its topic and content."
  def hear(phone, event, patience \\ 1_000) do
    case Enum.split_while(phone.messages, fn [_, _, _, name, _] -> name != event end) do
      {before, [[_, _, topic, _, content] | rest]} ->
        {:ok, topic, content, %{phone | messages: before ++ rest}}

      _ ->
        listen(phone, event, patience)
    end
  end

  defp listen(phone, event, patience) do
    socket = HTTP.get_socket(phone.connection)

    receive do
      {:tcp, ^socket, _} = message ->
        {:ok, connection, answers} = WebSocket.stream(phone.connection, message)
        bytes = for {:data, _, data} <- answers, into: "", do: data
        {:ok, state, frames} = WebSocket.decode(phone.socket, bytes)
        phone = %{phone | connection: connection, socket: state}

        if Enum.any?(frames, &match?({:close, _, _}, &1)) do
          {:closed, phone}
        else
          heard = for {:text, text} <- frames, do: JSON.decode!(text)
          hear(%{phone | messages: phone.messages ++ heard}, event, patience)
        end

      {:tcp_closed, ^socket} ->
        {:closed, phone}
    after
      patience -> {:silence, phone}
    end
  end

  def leave(phone), do: HTTP.close(phone.connection)
end
