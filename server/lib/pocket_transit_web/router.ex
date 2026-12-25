defmodule PocketTransitWeb.Router do
  use Phoenix.Router, helpers: false

  alias PocketTransitWeb.CityController

  get("/health", CityController, :health)
  get("/v1/cities", CityController, :index)
  get("/v1/cities/:city/manifest", CityController, :manifest)
  get("/v1/cities/:city/:version/:file", CityController, :file)
end
