# The whole game in one command: the server, serving the web client it was built with.
#
#   nix run github:…/crazytime-online          # then open http://localhost:1212
#
# Settings come from the environment as for the bare server (CRAZYTIME_ADDRESS, CRAZYTIME_PORT,
# CRAZYTIME_BOTS, RUST_LOG); CRAZYTIME_WEB_DIR may point at another built client.
{
  writeShellApplication,
  server,
  web,
}:

writeShellApplication {
  name = "crazytime-online";
  text = ''
    export CRAZYTIME_WEB_DIR="''${CRAZYTIME_WEB_DIR:-${web}}"
    exec ${server}/bin/crazytime-server "$@"
  '';
  meta = {
    description = "Chaoz Time: the game server, serving its web client (open http://localhost:1212)";
    mainProgram = "crazytime-online";
  };
}
