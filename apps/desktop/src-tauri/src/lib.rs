//! Desktop shell for VEX IQ Studio.
//!
//! There is deliberately no custom native code here: the app only needs
//! scoped file access, native file dialogs and opening documentation links,
//! all provided by official Tauri plugins. What the web view may do with them
//! is restricted in `capabilities/default.json`.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .run(tauri::generate_context!())
        .expect("error while running VEX IQ Studio");
}
