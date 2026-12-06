# The Chaoz Time game server (Rust), built from server/ with its Cargo.lock.
{ lib, rustPlatform }:

rustPlatform.buildRustPackage {
  pname = "crazytime-server";
  version = "0.1.0";

  src = lib.cleanSourceWith {
    src = ../server;
    # leave out local build output
    filter = path: _type: baseNameOf path != "target";
  };
  cargoLock.lockFile = ../server/Cargo.lock;

  meta = {
    description = "Chaoz Time game server: lobbies, matches and judging over WebSockets";
    mainProgram = "crazytime-server";
    platforms = lib.platforms.linux ++ lib.platforms.darwin;
  };
}
