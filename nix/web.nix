# The Chaoz Time web client as static files (dist/), to serve from any static host.
#
# serverUrl: where the game server is, e.g. "https://chaoz.example.org" (http(s) or ws(s)). Left
# null, the client uses the page's own host on port 1212. Override with
#   chaoz-time.packages.${system}.web.override { serverUrl = "https://…"; }
{
  lib,
  stdenvNoCC,
  nodejs_22,
  pnpm,
  fetchPnpmDeps,
  pnpmConfigHook,
  serverUrl ? null,
}:

stdenvNoCC.mkDerivation (finalAttrs: {
  pname = "chaoz-time-web";
  version = "0.1.0";

  src = lib.cleanSourceWith {
    src = ../web;
    filter = path: _type: !(builtins.elem (baseNameOf path) [ "node_modules" "dist" ]);
  };

  pnpmDeps = fetchPnpmDeps {
    inherit (finalAttrs) pname version src;
    fetcherVersion = 5;
    hash = "sha256-AjnVp8WYXafV58gRJhsdoqDXr5RjpWYPKVSKZJZJmyY=";
  };

  nativeBuildInputs = [
    nodejs_22
    pnpm
    pnpmConfigHook
  ];

  env = lib.optionalAttrs (serverUrl != null) { VITE_SERVER_URL = serverUrl; };

  buildPhase = ''
    runHook preBuild
    pnpm build
    runHook postBuild
  '';

  installPhase = ''
    runHook preInstall
    cp -r dist $out
    runHook postInstall
  '';

  meta.description = "Chaoz Time web client (static files)";
})
