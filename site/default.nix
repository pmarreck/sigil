# Keep the compiler, tests and review offline and independent of README edits.
{ pkgs }:
let
  inherit (pkgs.elmPackages) elm elm-format elm-test-rs elm-review;
  app = builtins.fromJSON (builtins.readFile ./elm.json);
  runtime = app.dependencies.direct // app.dependencies.indirect;
in
pkgs.stdenvNoCC.mkDerivation {
  name = "sigil-readme-elm";
  src = pkgs.lib.fileset.toSource {
    root = ./.;
    fileset = pkgs.lib.fileset.unions [ ./elm.json ./src ./tests ./review/elm.json ./review/src ];
  };
  nativeBuildInputs = [ elm elm-format elm-test-rs elm-review pkgs.nodejs ];
  buildPhase = import ./nix/elm-home.nix {
    inherit pkgs elm;
    projects = [
      { elmJson = ./elm.json; sources = import ./elm-srcs.nix; }
      { elmJson = ./review/elm.json; sources = import ./review/elm-srcs.nix; }
    ];
    extraSources = [ (import ./nix/test-runner-srcs.nix) ];
  } + ''
    export HOME="$TMPDIR" GHCRTS=-N2
    elm-format --validate src tests review/src
    elm make src/Main.elm --optimize --output=elm.js
    test -s elm.js
    elm-test-rs --offline --workers 2 --compiler "$(command -v elm)"
    elm-review --offline --compiler "$(command -v elm)"
    for pkg in ${pkgs.lib.concatStringsSep " " (pkgs.lib.mapAttrsToList (n: v: "${n}/${v}") runtime)}; do
      printf '\n%s\n' "$pkg" >>licenses.txt
      cat "$ELM_HOME/${elm.version}/packages/$pkg/LICENSE" >>licenses.txt
    done
  '';
  installPhase = ''
    mkdir -p "$out"
    cp elm.js licenses.txt "$out/"
  '';
}
