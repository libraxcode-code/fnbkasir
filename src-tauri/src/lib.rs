pub mod commands;
pub mod db_manager;
pub mod models;
pub mod report_service;

use std::fs;
use tauri::Manager;
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as AutostartManagerExt};

use crate::db_manager::DbManager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .setup(|app| {
            // Gunakan %LOCALAPPDATA%\com.kasirfnb.pos\ agar aman dari izin tulis C:\Program Files\
            let local_data_dir = app
                .path()
                .app_local_data_dir()
                .expect("Gagal memperoleh direktori AppLocalData Windows");

            let db_manager = DbManager::initialize(local_data_dir.clone())
                .expect("Gagal menginisialisasi Multi-Database SQLite");

            // Aktifkan Auto-Start Windows otomatis saat aplikasi pertama kali dijalankan
            let first_run_marker = local_data_dir.join(".autostart_initialized");
            if !first_run_marker.exists() {
                let autolaunch = app.autolaunch();
                if let Ok(false) = autolaunch.is_enabled() {
                    let _ = autolaunch.enable();
                }
                let _ = fs::write(&first_run_marker, "1");
            }

            app.manage(db_manager);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_bootstrap_state,
            commands::process_checkout,
            commands::save_product,
            commands::delete_product,
            commands::save_product_recipes,
            commands::record_stock_adjustment,
            commands::get_periods,
            commands::get_cross_period_report,
            commands::get_transaction_detail,
            commands::get_cross_month_stock_card,
            commands::get_month_end_closing_preview,
            commands::execute_month_end_closing,
            commands::list_backups,
            commands::update_store_settings,
            commands::get_system_paths,
            commands::open_data_folder,
            commands::get_autostart_status,
            commands::set_autostart_enabled,
        ])
        .run(tauri::generate_context!())
        .expect("Gagal menjalankan aplikasi desktop KasirFNB");
}
