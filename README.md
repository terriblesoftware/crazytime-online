# Chaoz Time

A real-time multiplayer clock-counting card game for the browser.

- `server/`: the authoritative game server (Rust, axum, WebSockets). Forked from the original
  hand-written game server.
- `web/`: the client (TypeScript, Svelte 5, PixiJS, three.js). Protocol types in
  `web/src/protocol/generated/` are generated from the server and never edited by hand.
- `docs/PLAN.md`: the plan and its decision log.

## Running a server

The game is two parts: the **server** (one small program, everything in memory) and the **web
client** (static files). The simplest setup is one process: the server serves the client too, so
there is a single address to open and share, `http://<host>:1212`. Pick whichever way suits you:

| You have…                                    | See                                          |
| -------------------------------------------- | -------------------------------------------- |
| Nix (any Linux or macOS), and want to try it | [Nix, no installation](#nix-no-installation) |
| no Nix                                       | [Without Nix](#without-nix)                  |
| NixOS, and want it as a service              | [NixOS service](#nixos-service)              |

Players open the address in a browser; the host shares the lobby's invite link, and
can add computer players in the Lobby tab.

### Nix, no installation

With [Nix](https://nixos.org/download) and flakes, this builds and starts the whole game in the
foreground (Ctrl+C stops it); nothing is installed:

```sh
nix run github:terriblesoftware/crazytime-online
# then open http://localhost:1212
```

Settings are environment variables, e.g. another port and no computer players:

```sh
CRAZYTIME_BOTS=0 CRAZYTIME_PORT=8080 nix run github:terriblesoftware/crazytime-online
```

If flakes are not enabled on your machine, add
`--extra-experimental-features 'nix-command flakes'` after `nix`. From a clone of this repository
it is just `nix run`. To keep the command around in a shell instead:
`nix shell github:terriblesoftware/crazytime-online`, then run `crazytime-online`.

Other outputs: `.#server` is the server alone, `.#web` the client alone (see
[Hosting the client separately](#hosting-the-client-separately)).

### Without Nix

You need [Rust](https://rustup.rs) 1.88 or newer, [Node.js](https://nodejs.org) 22.12 or newer
(or 20.19+) and [pnpm](https://pnpm.io/installation) 9 or newer (`corepack enable pnpm` sets it up
from Node).

```sh
git clone https://github.com/terriblesoftware/crazytime-online
cd crazytime-online

# the client, built to talk to the server it is served from ("/")
cd web
pnpm install --frozen-lockfile
VITE_SERVER_URL=/ pnpm build          # writes web/dist
cd ..

# the server
cd server
cargo build --release                 # writes server/target/release/crazytime-server

# run it, serving the client: then open http://localhost:1212
CRAZYTIME_WEB_DIR=../web/dist ./target/release/crazytime-server
```

The server is a single binary and the client a folder: copy `server/target/release/crazytime-server`
and `web/dist` anywhere (for example `/opt/crazytime-online/`) and point `CRAZYTIME_WEB_DIR` at the folder.

To keep it running on a Linux server with systemd, a unit like this in
`/etc/systemd/system/crazytime-online.service` does it (then `systemctl enable --now crazytime-online`):

```ini
[Unit]
Description=Chaoz Time game server
Wants=network-online.target
After=network-online.target

[Service]
ExecStart=/opt/crazytime-online/crazytime-server
Environment=CRAZYTIME_WEB_DIR=/opt/crazytime-online/web
# 127.0.0.1 behind a reverse proxy (below); 0.0.0.0 to serve it directly
Environment=CRAZYTIME_ADDRESS=127.0.0.1
DynamicUser=yes
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

### NixOS service

The flake has a NixOS module that runs the server as a hardened systemd service:

```nix
# flake.nix of your system
inputs.crazytime-online.url = "github:terriblesoftware/crazytime-online";

# a NixOS configuration
{ inputs, ... }: {
  imports = [ inputs.crazytime-online.nixosModules.default ];
  services.crazytime-online = {
    enable = true;
    serveWeb = true;         # serve the web client too: one address for the whole game
    # bots = false;          # don't let hosts add computer players
    # port = 1212;
    # adminPort = 1213;      # who is playing right now, on http://localhost:1213 of the server only
    # address = "127.0.0.1"; # the default: for a reverse proxy on the same machine (below)
    # address = "0.0.0.0"; openFirewall = true;   # or serve it directly
  };
}
```

With `serveWeb = false` (the default) it is the server alone, for a client hosted elsewhere.

## HTTPS and a domain (reverse proxy)

Behind a reverse proxy the server keeps its default address `127.0.0.1`, and the proxy forwards
everything to it, WebSocket upgrades included. With the client served by the server, that is one
site, e.g. `https://chaoz.example.org`.

On NixOS:

```nix
services.nginx.virtualHosts."chaoz.example.org" = {
  enableACME = true;
  forceSSL = true;
  locations."/" = { proxyPass = "http://127.0.0.1:1212"; proxyWebsockets = true; };
};
```

With nginx elsewhere:

```nginx
map $http_upgrade $connection_upgrade { default upgrade; '' close; }

server {
    server_name chaoz.example.org;
    listen 443 ssl;   # plus your certificate settings
    location / {
        proxy_pass http://127.0.0.1:1212;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header Host $host;
        proxy_read_timeout 1h;
    }
}
```

## Hosting the client separately

The client can also live on any static host (a CDN, another domain) while the server runs
elsewhere. Build it with the server's address, `http(s)://` or `ws(s)://`:

```sh
cd web && pnpm install --frozen-lockfile && VITE_SERVER_URL=https://chaoz.example.org pnpm build
# web/dist is the site
```

or with Nix:

```sh
nix build --impure --expr '(builtins.getFlake "github:terriblesoftware/crazytime-online").packages.${builtins.currentSystem}.web.override { serverUrl = "https://chaoz.example.org"; }'
# result/ is the site
```

and on NixOS: `services.nginx.virtualHosts."play.example.org".root =
inputs.crazytime-online.packages.${pkgs.system}.web.override { serverUrl = "https://chaoz.example.org"; };`.

`VITE_SERVER_URL` is the server's address, or `/` for "the server this page came from" (the setup
above). Left unset, the client looks for the server on its own host at port 1212 (the development
setup). Players can also change the address in the client's settings before joining a lobby.

## Settings

The server reads environment variables (the NixOS module sets them from its options):

| Variable              | Default   | Meaning                                                      |
| --------------------- | --------- | ------------------------------------------------------------ |
| `CRAZYTIME_ADDRESS`   | `0.0.0.0` | Address to listen on (`127.0.0.1` behind a reverse proxy).   |
| `CRAZYTIME_PORT`      | `1212`    | Port for the game (HTTP and WebSockets).                     |
| `CRAZYTIME_WEB_DIR`   | unset     | A built client (`web/dist`) to serve on the same address.    |
| `CRAZYTIME_BOTS`      | `1`       | `0` stops hosts from adding computer players.                |
| `CRAZYTIME_GAMES_DIR` | see below | Where the rounds played are written down; `off` for nowhere. |
| `CRAZYTIME_ADMIN_PORT` | unset    | Port for the admin's page (below), on this computer only.    |
| `RUST_LOG`            | unset     | Log filter, e.g. `info` or `debug`.                          |

Lobbies are in memory: one ends when its last player leaves. They outlive a restart (below).
If the port is taken (another server, or a second copy of this one), the server says so on start
and stops: pick another port, e.g. `CRAZYTIME_PORT=1313 nix run github:terriblesoftware/crazytime-online`.
A setting that does not read (a mistyped port or address) stops it too, naming the variable.

### Updating a running server

Restart it whenever you like (`nixos-rebuild switch`, `systemctl restart`): players see that the server is being
updated, and are back at their table by themselves, with the same code, seats, rules and cards. Only the round that was
being played starts over. Whoever is not back after 90 seconds loses their seat.

When the server is told to stop (SIGTERM or Ctrl+C), it writes the open lobbies to `lobbies-<port>.json` beside the
written games' folder. The next server on that port reads the file once and deletes it; after 15 minutes it is too old
and the lobbies are gone. Players can export their rules meanwhile, and afterwards if their lobby is gone. The file
holds the players' secret session tokens, so only the server's own user can read it. A crash saves nothing.

### The admin's page

With `CRAZYTIME_ADMIN_PORT=1213` (NixOS: `adminPort = 1213`), `http://localhost:1213` shows whether somebody is playing
right now, the open lobbies, and what was played on the last 14 days. It shows no names and changes nothing. It listens
on the server's own computer only, whatever `CRAZYTIME_ADDRESS` is; do not put it behind the reverse proxy. To see it
from yours:

```sh
ssh -L 1213:localhost:1213 your-server   # then open http://localhost:1213
```

`http://localhost:1213/status` has the same as JSON.

### Written games

The server writes every match down. In the file, a line is one of:

- `Lobby`: a random id (not its code), when it opened, and the version of the game. Written with its first match.
- `Match`: which one of that lobby it is, and who plays: their number in the lobby, name, hands, a bot's skill, and
  a fingerprint of a human's browser.
- `Round`: which one of that match it is, the cards, the rules, what everyone did when, and how it was judged. No
  names, only the players' numbers.
- `MatchEnd`: who won, or why it ended, and how many cards everyone had left. (A match without one was broken off
  when everyone left.)
- `Report`: what a player wrote about a round they found odd (the flag at the end of a round in the log).

The fingerprint is made from the browser's secret session token and the lobby's id. It is the same in all matches of a
lobby, and another one in every other lobby, so the files don't show who else a player has been. Whoever has the token
can still show which matches were theirs.

The server adds one file a day to `~/.local/state/crazytime-online/games` (as a service:
`/var/lib/crazytime-online/games`), about 5 KB a round, and never deletes any.

After a change to the rules, let the new version judge all those rounds again:

```sh
just replay                # what is judged differently now, sorted by kind, with an example of each
just replay accept 6d438   # this kind is as it should be: do not show it again
just replay anomalies      # the rounds players reported, with their notes
```

`CRAZYTIME_GAMES_DIR=<folder>` reads another folder, for example a copy from a server. An installed server does
the same with `crazytime-server replay`.

To judge by eye, `just judge` opens a page with all those rounds (or `just judge <folder or file>...`). It shows a
round step by step: the table, the rules with those at work lit, and what was expected and how each step was judged
when it was played and by the rules now. Rounds the two disagree on come first, at the step where they part. There
you say which is right. The round is then kept in `~/.local/state/crazytime-online/judged.jsonl`, up to that step, and
on your computer the tests fail whenever it is judged otherwise. (The file is yours: it is not part of the repo.) If neither is right, your note is kept,
and nothing is tested until you judge it again. Only `just judge` serves this page: it is not in the game that is
rolled out.

A few rounds are kept with the code in `server/tests/games` and judged
again by the tests; files with real rounds can be added there.

## Development

```sh
nix develop          # toolchains: rust, node, pnpm, just, playwright browsers
cd web && pnpm install && cd ..
just check           # all quality gates
just server          # run the game server on :1212
just web             # run the client dev server (it finds the server on :1212)
```

After changing any server wire type run `just gen` and commit the regenerated files.

### Releasing

Every change that is rolled out on the server gets a version of its own; the first public one is
0.1.0. Players see it on the wall of the side panel.

```sh
just release 0.1.1                 # on main, with everything committed
git push origin main v0.1.1
```

It sets the number (`server/Cargo.toml`, `server/Cargo.lock`, `web/package.json`; the Nix packages
read it from there), runs `just check` and `just nix-build`, commits, and tags the commit `v0.1.1`. If
anything fails, nothing is changed. A server can be held at a version:
`github:terriblesoftware/crazytime-online/v0.1.1`.

Raise the last number for fixes and small changes, the middle one for new features and changed rules.

### Versions

Three numbers, each with one job:

| Number                                  | Goes up when                                                    | Used for                                |
| --------------------------------------- | --------------------------------------------------------------- | --------------------------------------- |
| game version, `0.1.0`                   | anything is rolled out (`just release`)                         | what players see                        |
| `RULES_VERSION` (`server/src/rules.rs`) | any round is judged differently (`just replay` tells)           | noted in every written round            |
| `API_VERSION` (`server/src/lib.rs`)     | a page from before the change could not be played with any more | telling an open page that it is too old |

Raise the last two by one, in the same commit as the change (then `just gen` for the API). Additions a page
can do without, like a new skin or message, leave the API number as it is: a page passes over what it does
not know.

### Updating the Nix build

`nix/web.nix` pins the client's dependencies by hash. After changing web dependencies, run
`just nix-build`: on a hash mismatch it prints the new hash (`got: sha256-…`); put it in
`nix/web.nix` (`pnpmDeps.hash`).
