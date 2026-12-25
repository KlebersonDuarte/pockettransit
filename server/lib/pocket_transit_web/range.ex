defmodule PocketTransitWeb.Range do
  @moduledoc "The piece of a file that a phone asks for to continue a download."

  def read([header], size) do
    case Regex.run(~r/\Abytes=(\d{1,15})-(\d{0,15})\z/, header, capture: :all_but_first) do
      [first, ""] -> piece(String.to_integer(first), size - 1, size)
      [first, last] -> piece(String.to_integer(first), String.to_integer(last), size)
      nil -> :whole
    end
  end

  def read(_, _), do: :whole

  defp piece(first, last, size) when first < size and first <= last,
    do: {first, min(last, size - 1)}

  defp piece(_, _, _), do: :outside
end
