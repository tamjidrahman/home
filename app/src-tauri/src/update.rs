//! Newer versions of the Mac app, from this repo's releases on GitHub. Only one signed
//! with the key behind `pubkey` in tauri.conf.json is ever installed. On Linux the
//! package manager does this.

use tauri::AppHandle;

#[tauri::command]
pub fn app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[cfg(target_os = "macos")]
async fn newer(app: &AppHandle) -> Result<Option<tauri_plugin_updater::Update>, String> {
    use tauri_plugin_updater::UpdaterExt;

    let updater = app
        .updater_builder()
        .timeout(std::time::Duration::from_secs(120))
        .build()
        .map_err(|error| error.to_string())?;
    updater.check().await.map_err(|error| error.to_string())
}

/// The version there is to move to, if there is one.
#[tauri::command]
pub async fn update_check(app: AppHandle) -> Result<Option<String>, String> {
    #[cfg(target_os = "macos")]
    return Ok(newer(&app).await?.map(|update| update.version));
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        Ok(None)
    }
}

/// Puts the newest version in this one's place and starts it.
#[tauri::command]
pub async fn update_install(app: AppHandle) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    if let Some(update) = newer(&app).await? {
        update.download_and_install(|_, _| {}, || {}).await.map_err(|error| error.to_string())?;
        app.restart();
    }
    #[cfg(not(target_os = "macos"))]
    let _ = app;
    Ok(())
}
