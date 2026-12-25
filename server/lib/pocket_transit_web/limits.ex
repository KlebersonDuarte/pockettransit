defmodule PocketTransitWeb.Limits do
  @moduledoc "Counts living processes by key. A process that ends leaves the count by itself."

  def enter(key, most) do
    {:ok, _} = Registry.register(__MODULE__, key, nil)

    if Registry.count_match(__MODULE__, key, :_) > most do
      Registry.unregister(__MODULE__, key)
      :full
    else
      :ok
    end
  end
end
