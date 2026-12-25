defmodule PocketTransitWeb.ClientAddress do
  @moduledoc "Who is asking. Only a known proxy can speak for another address."

  @doc "The last forwarded address is the one that the proxy itself saw."
  def of(peer, headers) do
    with true <- peer in Application.fetch_env!(:pocket_transit, :trusted_proxies),
         {_, forwarded} <- List.keyfind(headers, "x-forwarded-for", 0),
         last = forwarded |> String.split(",") |> List.last() |> String.trim(),
         {:ok, address} <- parse(last) do
      network(address)
    else
      _ -> network(peer)
    end
  end

  def parse(text), do: text |> String.to_charlist() |> :inet.parse_strict_address()

  # A home has a whole /64 of IPv6, so each address of it cannot count as somebody else.
  defp network({0, 0, 0, 0, 0, 0xFFFF, _, _} = mapped), do: mapped
  defp network({a, b, c, d, _, _, _, _}), do: {a, b, c, d}
  defp network(address), do: address
end
