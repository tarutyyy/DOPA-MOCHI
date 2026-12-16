{
  description = "DOPA-MOCHI mock: Django shell + Vanilla JS game (dev environment)";

  # GitHub tarball の取得が遅かったため、公式チャンネルの tarball を使う(lock で版が固定される)
  inputs.nixpkgs.url = "https://channels.nixos.org/nixpkgs-unstable/nixexprs.tar.zst";

  outputs = { self, nixpkgs }:
    let
      # 開発機 (x86_64-linux) と、念のため aarch64 / macOS でも評価できるようにする
      systems = [ "x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin" ];
      forAll = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in {
      devShells = forAll (pkgs:
        let
          py = pkgs.python3.withPackages (ps: [ ps.django ps.channels ps.daphne ps.whitenoise ]);
        in {
          default = pkgs.mkShell {
            packages = [ py ];
            shellHook = ''
              export DJANGO_SETTINGS_MODULE=config.settings
              export DJANGO_DEBUG=''${DJANGO_DEBUG:-1}
            '';
          };
        });
    };
}
