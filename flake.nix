{
  description = "Chaoz Time: game server (Rust) + web client (Svelte/Pixi)";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs =
    {
      self,
      nixpkgs,
      flake-utils,
      ...
    }:
    flake-utils.lib.eachDefaultSystem (
      system:
      let
        pkgs = nixpkgs.legacyPackages.${system};
      in
      {
        packages = rec {
          # the game server alone (it serves the web client only if CRAZYTIME_WEB_DIR is set)
          server = pkgs.callPackage ./nix/server.nix { };
          # the web client as static files, for hosting anywhere (override serverUrl, see README)
          web = pkgs.callPackage ./nix/web.nix { };
          # everything in one: the server serving a client built for it (`nix run`)
          play = pkgs.callPackage ./nix/play.nix {
            inherit server;
            web = web.override { serverUrl = "/"; };
          };
          default = play;
        };

        devShells.default = pkgs.mkShell {
          packages = with pkgs; [
            # server
            cargo
            rustc
            clippy
            rustfmt
            rust-analyzer
            # web
            nodejs_22
            pnpm
            # e2e (browsers matched to the nixpkgs playwright version)
            playwright-driver.browsers
            # tooling
            just
          ];

          RUST_SRC_PATH = "${pkgs.rustPlatform.rustLibSrc}";
          PLAYWRIGHT_BROWSERS_PATH = "${pkgs.playwright-driver.browsers}";
          PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = "true";
          PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1";
        };
      }
    )
    // {
      # services.crazytime-online: the server as a systemd service (see nix/module.nix)
      nixosModules.default = import ./nix/module.nix self;
      overlays.default = final: _prev: {
        crazytime-online-server = final.callPackage ./nix/server.nix { };
        crazytime-online-web = final.callPackage ./nix/web.nix { };
        crazytime-online = final.callPackage ./nix/play.nix {
          server = final.crazytime-online-server;
          web = final.crazytime-online-web.override { serverUrl = "/"; };
        };
      };
    };
}
