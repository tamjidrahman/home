mod secrets;
mod sign_in;
mod update;

pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    builder
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_opener::init())
        .manage(secrets::Secrets::default())
        .manage(sign_in::Pending::default())
        .invoke_handler(tauri::generate_handler![
            secrets::secret_get,
            secrets::secret_set,
            secrets::secret_remove,
            sign_in::sign_in,
            sign_in::cancel_sign_in,
            update::app_version,
            update::update_check,
            update::update_install,
        ])
        .run(tauri::generate_context!())
        .expect("the app could not start");
}
