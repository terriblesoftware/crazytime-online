# Chaoz Time

A real-time multiplayer clock-counting card game for the browser.

- `server/` — authoritative game server (Rust, axum, WebSockets). Forked from the original hand-written
  game server; known issues inherited from it are tracked in `server/KNOWN_ISSUES.md`.
- `web/` — client (TypeScript, Svelte 5, PixiJS). Protocol types in `web/src/protocol/generated/` are
  generated from the server and never edited by hand.
- `docs/PLAN.md` — the plan; `docs/wireframes/` — interactive grey-box wireframe from planning.

## Development

```sh
nix develop          # toolchains: rust, node, pnpm, just, playwright browsers
cd web && pnpm install && cd ..
just check           # all quality gates
just server          # run the game server on :1212
just web             # run the client dev server
```

After changing any server wire type run `just gen` and commit the regenerated files.

## Deployment (Nix)

The flake provides the server as a package and a NixOS module, and the web client as static files
to host anywhere (they are separate: the client only needs to know the server's address).

```nix
# flake.nix of your server
inputs.chaoz-time.url = "git+https://…/crazytime-online";   # or a path / github: URL

# a NixOS configuration
{ inputs, ... }: {
  imports = [ inputs.chaoz-time.nixosModules.default ];
  services.chaoz-time = {
    enable = true;
    # address = "127.0.0.1";   # default: for a reverse proxy on the same machine
    # port = 1212;
    # bots = true;             # let hosts add computer players
    # address = "0.0.0.0"; openFirewall = true;   # or serve it directly
  };
}
```

Behind a reverse proxy, forward `/` (WebSocket upgrades) and `/generate_token` to the server, e.g.
with nginx: `locations."/" = { proxyPass = "http://127.0.0.1:1212"; proxyWebsockets = true; };`.

The web client, built for that server:

```sh
nix build --impure --expr '(builtins.getFlake (toString ./.)).packages.${builtins.currentSystem}.web.override { serverUrl = "https://chaoz.example.org"; }'
# result/ is the static site (index.html, assets/, art/, audio/): serve it from any static host
```

or in a NixOS config: `services.nginx.virtualHosts."play.example.org".root =
inputs.chaoz-time.packages.${pkgs.system}.web.override { serverUrl = "https://chaoz.example.org"; };`.
Without `serverUrl` the client looks for the server on its own host at port 1212.

The server keeps everything in memory (lobbies end when their players leave); environment variables:
`CRAZYTIME_ADDRESS` (default `0.0.0.0`), `CRAZYTIME_PORT` (default `1212`), `CRAZYTIME_DEV_BOTS=1`
(computer players), `RUST_LOG`.
