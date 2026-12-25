FROM elixir:1.20.5-otp-29-alpine AS build
WORKDIR /build
ENV MIX_ENV=prod
RUN mix local.hex --force && mix local.rebar --force
COPY mix.exs mix.lock ./
RUN mix deps.get --only prod && mix deps.compile
COPY config config
COPY lib lib
RUN mix release

FROM alpine:3.25.1
RUN apk add --no-cache libstdc++ ncurses-libs openssl && adduser -D -H -u 10001 transit
COPY --from=build /build/_build/prod/rel/pocket_transit /app
USER transit
ENV RELEASE_DISTRIBUTION=none RELEASE_TMP=/tmp
EXPOSE 4080
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s CMD wget -qO- http://127.0.0.1:4080/health || exit 1
CMD ["/app/bin/pocket_transit", "start"]
