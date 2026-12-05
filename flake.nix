{
  description = "Chaoz Time: game server (Rust) + web client (Svelte/Pixi)";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs = { nixpkgs, flake-utils, ... }:
    flake-utils.lib.eachDefaultSystem (system:
      let
        pkgs = nixpkgs.legacyPackages.${system};
      in
      {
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
      });
}
