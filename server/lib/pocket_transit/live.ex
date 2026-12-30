defmodule PocketTransit.Live do
  @moduledoc "Buses of the lines that somebody is watching. Nothing is written anywhere."

  alias PocketTransit.Live.{Source, Sources, Watchers}

  def city?(city), do: Registry.lookup(Sources, city) != []

  def line?(line), do: line =~ ~r/\A[0-9A-Za-z][0-9A-Za-z .-]{0,11}\z/

  def topic(city, line), do: "line:#{city}:#{line}"

  @doc """
  Counts the calling process as somebody who watches the line until it ends.

  The source itself gives the first positions, so that they never arrive after a newer change.
  """
  def watch(city, line, give) do
    {:ok, _} = Registry.register(Watchers, city, line)
    Source.snapshot(city, line, give)
  end

  def watched_lines(city) do
    Watchers |> Registry.lookup(city) |> MapSet.new(fn {_, line} -> line end)
  end
end
