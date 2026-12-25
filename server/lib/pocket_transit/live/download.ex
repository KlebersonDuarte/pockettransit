defmodule PocketTransit.Live.Download do
  @moduledoc "Reads the address of a public source without trusting it."

  @most_bytes 5 * 1024 * 1024

  def read(address) do
    collect = fn {:data, piece}, {request, response} ->
      size = Req.Response.get_private(response, :size, 0) + byte_size(piece)
      response = Req.Response.put_private(response, :size, size)

      if size > @most_bytes do
        {:halt, {request, response}}
      else
        {:cont, {request, update_in(response.body, &[&1, piece])}}
      end
    end

    options = [
      into: collect,
      compressed: false,
      redirect: false,
      retry: false,
      connect_options: [timeout: 5_000],
      receive_timeout: 10_000
    ]

    case Req.get(address, options) do
      {:ok, %Req.Response{status: 200} = response} ->
        if Req.Response.get_private(response, :size, 0) in 1..@most_bytes,
          do: {:ok, IO.iodata_to_binary(response.body)},
          else: :error

      _ ->
        :error
    end
  end
end
