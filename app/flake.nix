{
  description = "basha, the house on a phone and a desktop";

  inputs.nixpkgs.url = "github:nixos/nixpkgs/nixos-unstable";

  outputs = { self, nixpkgs }:
    let
      pkgs = nixpkgs.legacyPackages.x86_64-linux;
      libraries = with pkgs; [ webkitgtk_4_1 gtk3 libsoup_3 dbus openssl librsvg glib-networking ];
    in
    {
      # What `npm run desktop` needs on Linux. A Mac needs only Node, Rust and Xcode's tools.
      devShells.x86_64-linux.default = pkgs.mkShell {
        nativeBuildInputs = with pkgs; [ cargo rustc rustfmt clippy pkg-config nodejs_24 wrapGAppsHook3 ];
        buildInputs = libraries;
        # npm's build of the Tauri tool looks for these where NixOS has nothing.
        LD_LIBRARY_PATH = pkgs.lib.makeLibraryPath [ pkgs.xz pkgs.bzip2 ];
      };

      packages.x86_64-linux.default = pkgs.rustPlatform.buildRustPackage {
        pname = "basha";
        version = (pkgs.lib.importJSON ./package.json).version;
        src = self;
        cargoRoot = "src-tauri";
        buildAndTestSubdir = "src-tauri";
        cargoLock.lockFile = ./src-tauri/Cargo.lock;
        # After package-lock.json changes, build once and copy the hash it reports.
        npmDeps = pkgs.fetchNpmDeps {
          src = self;
          hash = "sha256-O6IlcTb2tsLO2eArU9Tj0LAv/5Qp38ZvV5EVbC/clfY=";
        };
        nativeBuildInputs = with pkgs; [ cargo-tauri.hook nodejs_24 npmHooks.npmConfigHook pkg-config wrapGAppsHook3 ];
        buildInputs = libraries;
        env = {
          CI = "true";
          EXPO_NO_TELEMETRY = "1";
        };
        tauriBundleType = "deb";
        meta.mainProgram = "basha";
      };
    };
}
