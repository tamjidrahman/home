mod secrets;
mod sign_in;

pub fn run() {
    tauri::Builder::default()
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
        ])
        .run(tauri::generate_context!())
        .expect("the app could not start");
}
