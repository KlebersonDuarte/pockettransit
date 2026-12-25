defmodule PocketTransit.MixProject do
  use Mix.Project

  def project do
    [
      app: :pocket_transit,
      version: "0.1.0",
      elixir: "~> 1.20",
      elixirc_paths: if(Mix.env() == :test, do: ["lib", "test/support"], else: ["lib"]),
      elixirc_options: [warnings_as_errors: true],
      start_permanent: Mix.env() == :prod,
      deps: deps()
    ]
  end

  def application do
    [mod: {PocketTransit.Application, []}, extra_applications: [:logger]]
  end

  defp deps do
    [
      {:bandit, "~> 1.16"},
      {:phoenix, "~> 1.8"},
      {:protobuf, "~> 0.17"},
      {:req, "~> 0.7"},
      {:mix_audit, "~> 2.1", only: :test, runtime: false},
      {:mint_web_socket, "~> 1.0", only: :test}
    ]
  end
end
