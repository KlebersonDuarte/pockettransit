defmodule PocketTransit.Cities do
  @moduledoc "Packages created by the converter, one folder for each city."

  @files ["timetable.ptk", "places.ptk", "map.pmtiles"]

  def all do
    case File.ls(root()) do
      {:ok, names} -> names |> Enum.sort() |> Enum.flat_map(&List.wrap(describe(&1)))
      {:error, _} -> []
    end
  end

  @doc "What the manifest says. Phones check the signature, not the server."
  def describe(city) do
    with {:ok, text} <- manifest(city),
         {:ok, %{"payload" => payload}} <- JSON.decode(text),
         {:ok, %{"name" => name, "version" => version, "area" => area}} <- JSON.decode(payload) do
      %{city: city, name: name, version: version, area: area}
    else
      _ -> nil
    end
  end

  def manifest(city), do: if(name?(city), do: File.read(path([city, "manifest"])), else: :error)

  @doc "Path and size of a file that a phone can download."
  def file(city, version, file) do
    path = path([city, version, file])

    with true <- name?(city) and name?(version) and file in @files,
         {:ok, %File.Stat{type: :regular, size: size}} <- File.stat(path) do
      {:ok, path, size}
    else
      _ -> :error
    end
  end

  defp name?(text), do: text =~ ~r/\A[a-z0-9][a-z0-9-]{0,39}\z/
  defp path(names), do: Path.join([root() | names])
  defp root, do: Application.fetch_env!(:pocket_transit, :cities)
end
