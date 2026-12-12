fn main() {
    println!("cargo:rerun-if-env-changed=WINLET_DEFAULT_LANG");
    tauri_build::build();
}
