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
        # the game server, and the web client as static files (hosted separately)
        packages = {
          server = pkgs.callPackage ./nix/server.nix { };
          web = pkgs.callPackage ./nix/web.nix { };
          default = self.packages.${system}.server;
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
      # services.chaoz-time: the server as a systemd service (see nix/module.nix)
      nixosModules.default = import ./nix/module.nix self;
      overlays.default = final: _prev: {
        chaoz-time-server = final.callPackage ./nix/server.nix { };
        chaoz-time-web = final.callPackage ./nix/web.nix { };
      };
    };
}
