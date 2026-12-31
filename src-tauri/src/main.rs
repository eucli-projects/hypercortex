#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app_downloads;
mod app_layout;
mod backend_lifecycle;
mod backend_sidecar;
mod control_server;
mod data_dir;
mod external_link_guard;
mod fw_window;
mod launch_config;
mod native_dialog;
mod pasted_asset_staging;
mod shutdown;
mod single_instance;
mod standalone_tray;

use backend_sidecar::{start_backend, BackendEndpoint, BackendState};
use control_server::{
    available_commands, start_control_server, ControlServerConfig, HYPERCORTEX_APP_ID,
};
use data_dir::DataDirStatus;
use fw_window::{
    app_ready, apply_fw_args, fw_initial_command, fw_launch_info, install_window_policy,
    parse_fw_args, report_available_commands, take_shutdown_requested, FwWindowState,
};
use shutdown::ShutdownState;
use std::sync::Arc;
use tauri::{Manager, WindowEvent};

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct PickedDir {
    dir: String,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct PickedFile {
    path: String,
    name: String,
}

#[tauri::command]
async fn backend_endpoint(
    app: tauri::AppHandle,
    state: tauri::State<'_, Arc<BackendState>>,
) -> Result<BackendEndpoint, String> {
    let state_inner = state.inner().clone();
    if let Err(error) = start_backend(app, state_inner).await {
        state.set_runtime_error(error.clone());
        return Err(error);
    }
    state.endpoint().await
}

#[tauri::command]
fn data_dir_status(
    app: tauri::AppHandle,
    state: tauri::State<'_, Arc<BackendState>>,
) -> Result<DataDirStatus, String> {
    data_dir::data_dir_status(&app, state.runtime_error())
}

#[tauri::command]
async fn pick_data_dir(
    app: tauri::AppHandle,
    state: tauri::State<'_, Arc<BackendState>>,
) -> Result<Option<DataDirStatus>, String> {
    let Some(path) = native_dialog::run_file_dialog(&app, |dialog| {
        dialog.set_title("选择 HyperCortex 数据目录").pick_folder()
    })?
    else {
        return Ok(None);
    };
    data_dir::save_data_dir(&app, &path)?;
    state.stop().await;
    state.clear_runtime_state();
    let state_inner = state.inner().clone();
    if let Err(error) = start_backend(app.clone(), state_inner).await {
        state.set_runtime_error(error.clone());
        return Err(error);
    }
    Ok(Some(data_dir::data_dir_status(&app, None)?))
}

#[tauri::command]
async fn restart_backend(
    app: tauri::AppHandle,
    state: tauri::State<'_, Arc<BackendState>>,
) -> Result<DataDirStatus, String> {
    state.stop().await;
    state.clear_runtime_state();
    let state_inner = state.inner().clone();
    if let Err(error) = start_backend(app.clone(), state_inner).await {
        state.set_runtime_error(error.clone());
        return Err(error);
    }
    data_dir::data_dir_status(&app, None)
}

#[tauri::command]
fn pick_legacy_data_dir(app: tauri::AppHandle) -> Result<Option<PickedDir>, String> {
    Ok(native_dialog::run_file_dialog(&app, |dialog| {
        dialog
            .set_title("选择旧版 HyperCortex 数据目录")
            .pick_folder()
    })?
    .map(|dir| PickedDir {
        dir: dir.display().to_string(),
    }))
}

#[tauri::command]
fn pick_asset_files(
    app: tauri::AppHandle,
    extensions: Vec<String>,
) -> Result<Vec<PickedFile>, String> {
    let normalized: Vec<String> = extensions
        .into_iter()
        .map(|ext| ext.trim().trim_start_matches('.').to_ascii_lowercase())
        .filter(|ext| !ext.is_empty() && ext.chars().all(|ch| ch.is_ascii_alphanumeric()))
        .collect();
    if normalized.is_empty() {
        return Err("附件类型列表为空".to_string());
    }

    let picked = native_dialog::run_file_dialog(&app, |dialog| {
        dialog
            .set_title("选择附件文件")
            .add_filter("支持的附件", &normalized)
            .pick_files()
    })?
    .unwrap_or_default();

    Ok(picked
        .into_iter()
        .map(|path| PickedFile {
            name: path
                .file_name()
                .map(|name| name.to_string_lossy().to_string())
                .unwrap_or_default(),
            path: path.display().to_string(),
        })
        .collect())
}

#[tauri::command]
fn hide_to_tray(
    app: tauri::AppHandle,
    state: tauri::State<'_, Arc<FwWindowState>>,
) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "主窗口不存在".to_string())?;
    fw_window::hide_to_tray(&window, &state).map_err(|e| format!("隐藏窗口失败: {e}"))
}

#[tauri::command]
fn app_downloads_list(
    app: tauri::AppHandle,
) -> Result<app_downloads::AppDownloadsPayload, String> {
    app_downloads::list_downloads(&app)
}

#[tauri::command]
fn app_downloads_open_file(app: tauri::AppHandle, id: String) -> Result<(), String> {
    app_downloads::open_download_file(&app, &id)
}

#[tauri::command]
fn app_downloads_reveal_file(app: tauri::AppHandle, id: String) -> Result<(), String> {
    app_downloads::reveal_download_file(&app, &id)
}

#[tauri::command]
fn app_downloads_open_dir(app: tauri::AppHandle) -> Result<(), String> {
    app_downloads::open_download_dir(&app)
}

#[tauri::command]
fn app_downloads_remove(
    app: tauri::AppHandle,
    id: String,
) -> Result<app_downloads::AppDownloadsPayload, String> {
    app_downloads::remove_download_record(&app, &id)
}

#[tauri::command]
fn app_downloads_clear(
    app: tauri::AppHandle,
) -> Result<app_downloads::AppDownloadsPayload, String> {
    app_downloads::clear_download_records(&app)
}

#[tauri::command]
fn app_downloads_pause(app: tauri::AppHandle, id: String) -> Result<(), String> {
    app_downloads::pause_download(&app, &id)
}

#[tauri::command]
fn app_downloads_resume(app: tauri::AppHandle, id: String) -> Result<(), String> {
    app_downloads::resume_download(&app, &id)
}

#[tauri::command]
fn app_downloads_cancel(app: tauri::AppHandle, id: String) -> Result<(), String> {
    app_downloads::cancel_download(&app, &id)
}

#[tauri::command]
fn app_downloads_get_settings(
    app: tauri::AppHandle,
) -> Result<app_downloads::AppDownloadSettings, String> {
    app_downloads::load_settings(&app)
}

#[tauri::command]
fn app_downloads_pick_dir(
    app: tauri::AppHandle,
) -> Result<Option<app_downloads::AppDownloadSettings>, String> {
    let Some(path) = native_dialog::run_file_dialog(&app, |dialog| {
        dialog.set_title("选择 HyperCortex 下载目录").pick_folder()
    })?
    else {
        return Ok(None);
    };
    app_downloads::set_custom_download_dir(&app, &path).map(Some)
}

#[tauri::command]
fn app_downloads_reset_dir(
    app: tauri::AppHandle,
) -> Result<app_downloads::AppDownloadSettings, String> {
    app_downloads::reset_download_dir(&app)
}

#[tauri::command]
fn write_clipboard_text(text: String) -> Result<(), String> {
    let mut clipboard = arboard::Clipboard::new().map_err(|e| format!("打开剪贴板失败: {e}"))?;
    clipboard
        .set_text(text)
        .map_err(|e| format!("写入剪贴板失败: {e}"))
}

#[tauri::command]
fn read_clipboard_text() -> Result<String, String> {
    let mut clipboard = arboard::Clipboard::new().map_err(|e| format!("打开剪贴板失败: {e}"))?;
    match clipboard.get_text() {
        Ok(text) => Ok(text),
        Err(arboard::Error::ContentNotAvailable) => Ok(String::new()),
        Err(e) => Err(format!("读取剪贴板失败: {e}")),
    }
}

fn desktop_identifier() -> &'static str {
    #[cfg(debug_assertions)]
    {
        "com.fastwindow.hypercortex.dev"
    }
    #[cfg(not(debug_assertions))]
    {
        "com.fastwindow.hypercortex"
    }
}

fn main() {
    launch_config::sanitize_webview_env();
    let fw_args = parse_fw_args();
    let launch = match launch_config::init() {
        Ok(config) => config,
        Err(error) => {
            eprintln!("[hypercortex] {error}");
            std::process::exit(1);
        }
    };
    let desktop_identifier = launch.desktop_identifier(desktop_identifier());
    let webview_data_dir = match launch.prepare_webview_data_dir() {
        Ok(dir) => dir,
        Err(error) => {
            eprintln!("[hypercortex] {error}");
            std::process::exit(1);
        }
    };
    if single_instance::forward_to_existing_instance(&fw_args, &desktop_identifier) {
        return;
    }

    #[cfg(debug_assertions)]
    let context = tauri::generate_context!("tauri.conf.dev.json");
    #[cfg(not(debug_assertions))]
    let context = tauri::generate_context!("tauri.conf.json");

    let backend_state = Arc::new(BackendState::default());
    let backend_state_setup = backend_state.clone();
    let window_state = Arc::new(FwWindowState::default());
    let window_state_setup = window_state.clone();
    let shutdown_state = ShutdownState::new(
        backend_state.clone(),
        window_state.clone(),
        desktop_identifier.clone(),
    );
    let shutdown_state_setup = shutdown_state.clone();

    tauri::Builder::default()
        .plugin(external_link_guard::plugin())
        .manage(backend_state)
        .manage(window_state)
        .manage(app_downloads::AppDownloadsState::default())
        .invoke_handler(tauri::generate_handler![
            backend_endpoint,
            data_dir_status,
            pick_data_dir,
            restart_backend,
            pick_legacy_data_dir,
            pick_asset_files,
            pasted_asset_staging::stage_pasted_asset_file,
            pasted_asset_staging::cleanup_staged_pasted_asset_files,
            hide_to_tray,
            write_clipboard_text,
            read_clipboard_text,
            external_link_guard::open_external_url,
            app_downloads_list,
            app_downloads_open_file,
            app_downloads_reveal_file,
            app_downloads_open_dir,
            app_downloads_remove,
            app_downloads_clear,
            app_downloads_pause,
            app_downloads_resume,
            app_downloads_cancel,
            app_downloads_get_settings,
            app_downloads_pick_dir,
            app_downloads_reset_dir,
            app_ready,
            fw_initial_command,
            fw_launch_info
        ])
        .setup(move |app| {
            fw_window::create_main_window(
                app.handle(),
                Some(&webview_data_dir),
                launch.cdp_port(),
            )?;
            let window = app
                .get_webview_window("main")
                .expect("main window not found");
            app_downloads::attach_window_download_handler(app.handle(), &window);
            let shutdown_for_tray = shutdown_state_setup.clone();
            standalone_tray::install_standalone_tray(
                app,
                &fw_args,
                window_state_setup.clone(),
                Arc::new(move |app| shutdown_for_tray.shutdown(app)),
            )?;
            let standalone_launch = !fw_args.launched;
            let app_handle_for_window_close = app.handle().clone();
            let window_state_for_window_close = window_state_setup.clone();
            let shutdown_for_window_close = shutdown_state_setup.clone();
            window.on_window_event(move |event| {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    if standalone_launch && !take_shutdown_requested(&window_state_for_window_close)
                    {
                        api.prevent_close();
                        if let Some(window) = app_handle_for_window_close.get_webview_window("main")
                        {
                            let _ =
                                fw_window::hide_to_tray(&window, &window_state_for_window_close);
                        }
                    } else {
                        api.prevent_close();
                        shutdown_for_window_close.shutdown(app_handle_for_window_close.clone());
                    }
                }
            });
            install_window_policy(&window, &fw_args, window_state_setup.clone());
            apply_fw_args(&window, &fw_args, &window_state_setup);
            start_control_server(
                app.handle().clone(),
                window_state_setup.clone(),
                ControlServerConfig {
                    name: "fw-hypercortex-control",
                    app_id: HYPERCORTEX_APP_ID,
                    server_id: "fw-control",
                    bind_addr: "127.0.0.1:0",
                    token: control_server::session_token(),
                    announce_to_stdout: true,
                },
            )?;
            single_instance::start_single_instance_server(
                app.handle().clone(),
                window_state_setup.clone(),
                &desktop_identifier,
            )?;
            report_available_commands(serde_json::json!(available_commands()));

            let handle = app.handle().clone();
            let state = backend_state_setup.clone();
            tauri::async_runtime::spawn(async move {
                if let Err(e) = start_backend(handle, state).await {
                    backend_state_setup.set_runtime_error(e.clone());
                    eprintln!("[hypercortex-app] {e}");
                }
            });
            Ok(())
        })
        .build(context)
        .expect("error while building HyperCortex app")
        .run(move |app_handle, event| {
            if let tauri::RunEvent::ExitRequested { api, .. } = event {
                if !shutdown_state.is_shutting_down() {
                    api.prevent_exit();
                    shutdown_state.shutdown(app_handle.clone());
                }
            }
        });
}
