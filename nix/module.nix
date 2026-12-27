# NixOS module: the Chaoz Time game server as a hardened systemd service.
#
#   inputs.crazytime-online.url = "…";
#   imports = [ inputs.crazytime-online.nixosModules.default ];
#   services.crazytime-online = {
#     enable = true;
#     # behind a reverse proxy (WebSockets on "/"): keep the default 127.0.0.1
#     # address = "0.0.0.0"; openFirewall = true;   # or serve it directly
#     # serveWeb = true;   # and serve the web client from the same address
#   };
self:
{
  config,
  lib,
  pkgs,
  ...
}:

let
  cfg = config.services.crazytime-online;
  inherit (lib)
    mkEnableOption
    mkIf
    mkOption
    types
    ;
in
{
  options.services.crazytime-online = {
    enable = mkEnableOption "the Chaoz Time game server";

    package = mkOption {
      type = types.package;
      default = self.packages.${pkgs.stdenv.hostPlatform.system}.server;
      defaultText = lib.literalExpression "crazytime-online.packages.\${system}.server";
      description = "The server package to run.";
    };

    address = mkOption {
      type = types.str;
      default = "127.0.0.1";
      example = "0.0.0.0";
      description = ''
        Address to listen on. The default suits a reverse proxy on the same machine (forward
        WebSocket upgrades on "/"); use 0.0.0.0 (or ::) to serve it directly.
      '';
    };

    port = mkOption {
      type = types.port;
      default = 1212;
      description = "Port to listen on (HTTP and WebSockets).";
    };

    openFirewall = mkOption {
      type = types.bool;
      default = false;
      description = "Open the port in the firewall (when serving directly).";
    };

    serveWeb = mkOption {
      type = types.bool;
      default = false;
      description = ''
        Serve the web client from the server too, so one address is the whole game: open
        http(s)://<host>/ (behind the reverse proxy) or http://<host>:<port>/ to play.
      '';
    };

    webPackage = mkOption {
      type = types.package;
      default = self.packages.${pkgs.stdenv.hostPlatform.system}.web.override { serverUrl = "/"; };
      defaultText = lib.literalExpression ''crazytime-online.packages.''${system}.web.override { serverUrl = "/"; }'';
      description = "The web client to serve with `serveWeb` (built to talk to the server it came from).";
    };

    bots = mkOption {
      type = types.bool;
      default = true;
      description = "Let hosts add computer players to their lobbies (CRAZYTIME_BOTS).";
    };

    writeGames = mkOption {
      type = types.bool;
      default = true;
      description = ''
        Write every match played down in /var/lib/crazytime-online/games (who played, by the names
        they chose, moves and judgements), so a later version can judge the same rounds again, and
        players can report anomalies.
      '';
    };

    logLevel = mkOption {
      type = types.str;
      default = "info";
      example = "debug";
      description = "Log filter (RUST_LOG).";
    };
  };

  config = mkIf cfg.enable {
    systemd.services.crazytime-online = {
      description = "Chaoz Time game server";
      wantedBy = [ "multi-user.target" ];
      wants = [ "network-online.target" ];
      after = [ "network-online.target" ];

      environment = {
        CRAZYTIME_ADDRESS = cfg.address;
        CRAZYTIME_PORT = toString cfg.port;
        CRAZYTIME_BOTS = if cfg.bots then "1" else "0";
        RUST_LOG = cfg.logLevel;
      }
      // lib.optionalAttrs (!cfg.writeGames) { CRAZYTIME_GAMES_DIR = "off"; }
      // lib.optionalAttrs cfg.serveWeb { CRAZYTIME_WEB_DIR = "${cfg.webPackage}"; };

      serviceConfig = {
        ExecStart = lib.getExe cfg.package;
        Restart = "on-failure";
        RestartSec = 2;
        DynamicUser = true;
        # lobbies live in memory; only the rounds played are written down
        StateDirectory = lib.mkIf cfg.writeGames "crazytime-online";
        ProtectSystem = "strict";
        ProtectHome = true;
        PrivateTmp = true;
        PrivateDevices = true;
        ProtectKernelTunables = true;
        ProtectKernelModules = true;
        ProtectKernelLogs = true;
        ProtectControlGroups = true;
        ProtectClock = true;
        ProtectHostname = true;
        ProtectProc = "invisible";
        ProcSubset = "pid";
        NoNewPrivileges = true;
        LockPersonality = true;
        MemoryDenyWriteExecute = true;
        RestrictRealtime = true;
        RestrictSUIDSGID = true;
        RestrictNamespaces = true;
        RestrictAddressFamilies = [
          "AF_INET"
          "AF_INET6"
        ];
        SystemCallArchitectures = "native";
        SystemCallFilter = [ "@system-service" ];
        CapabilityBoundingSet = lib.optionals (cfg.port < 1024) [ "CAP_NET_BIND_SERVICE" ];
        AmbientCapabilities = lib.optionals (cfg.port < 1024) [ "CAP_NET_BIND_SERVICE" ];
        UMask = "0077";
      };
    };

    networking.firewall.allowedTCPPorts = mkIf cfg.openFirewall [ cfg.port ];
  };
}
