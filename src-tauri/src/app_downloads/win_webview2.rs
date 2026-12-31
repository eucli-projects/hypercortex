//! Windows 原生 WebView2 下载接管（实时字节进度、速率、暂停/继续/取消）。

use std::cell::RefCell;
use std::collections::HashMap;
use std::path::PathBuf;

use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2DownloadOperation, ICoreWebView2_4, COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON,
    COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_CANCELED,
    COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_PAUSED, COREWEBVIEW2_DOWNLOAD_STATE,
    COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED, COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS,
};
use webview2_com::{
    take_pwstr, BytesReceivedChangedEventHandler, DownloadStartingEventHandler,
    StateChangedEventHandler,
};
use windows::core::{Interface, BOOL, HSTRING, PWSTR};

use super::{
    begin_download, finish_download, normalize_explorer_path, set_download_paused,
    set_download_resumed, update_download_progress, DownloadFinishInfo,
};

thread_local! {
    static ACTIVE_OPERATIONS: RefCell<HashMap<String, ICoreWebView2DownloadOperation>> =
        RefCell::new(HashMap::new());
}

fn register_operation(id: String, op: ICoreWebView2DownloadOperation) {
    ACTIVE_OPERATIONS.with(|ops| {
        ops.borrow_mut().insert(id, op);
    });
}

fn unregister_operation(id: &str) {
    ACTIVE_OPERATIONS.with(|ops| {
        ops.borrow_mut().remove(id);
    });
}

pub(super) fn pause_operation(app: &tauri::AppHandle, id: String) -> Result<(), String> {
    let _ = app.run_on_main_thread(move || {
        let op = ACTIVE_OPERATIONS.with(|ops| ops.borrow().get(&id).cloned());
        if let Some(op) = op {
            unsafe {
                let _ = op.Pause();
            }
        }
    });
    Ok(())
}

pub(super) fn resume_operation(app: &tauri::AppHandle, id: String) -> Result<(), String> {
    let _ = app.run_on_main_thread(move || {
        let op = ACTIVE_OPERATIONS.with(|ops| ops.borrow().get(&id).cloned());
        if let Some(op) = op {
            unsafe {
                let mut can_resume = BOOL::from(false);
                if op.CanResume(&mut can_resume).is_ok() && can_resume.as_bool() {
                    let _ = op.Resume();
                }
            }
        }
    });
    Ok(())
}

pub(super) fn cancel_operation(
    app: &tauri::AppHandle,
    id: String,
    raw_url: String,
    was_paused: bool,
) -> Result<(), String> {
    let app_handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        let op = ACTIVE_OPERATIONS.with(|ops| ops.borrow().get(&id).cloned());
        if let Some(op) = op {
            unsafe {
                let _ = op.Cancel();
            }
        }
        if was_paused {
            unregister_operation(&id);
            finish_download(
                &app_handle,
                DownloadFinishInfo {
                    download_id: Some(&id),
                    raw_url: &raw_url,
                    path: None,
                    success: false,
                    failure_message: Some("已取消".to_string()),
                },
            );
        }
    });
    Ok(())
}

fn read_total_bytes(op: &ICoreWebView2DownloadOperation) -> Option<u64> {
    let mut total: i64 = -1;
    unsafe {
        let _ = op.TotalBytesToReceive(&mut total);
    }
    (total > 0).then_some(total as u64)
}

fn read_bytes_received(op: &ICoreWebView2DownloadOperation) -> u64 {
    let mut received: i64 = 0;
    unsafe {
        let _ = op.BytesReceived(&mut received);
    }
    received.max(0) as u64
}

fn read_operation_uri(op: &ICoreWebView2DownloadOperation) -> windows::core::Result<String> {
    let mut raw = PWSTR::null();
    unsafe {
        op.Uri(&mut raw)?;
    }
    Ok(take_pwstr(raw))
}

fn read_operation_result_path(
    op: &ICoreWebView2DownloadOperation,
) -> windows::core::Result<PathBuf> {
    let mut raw = PWSTR::null();
    unsafe {
        op.ResultFilePath(&mut raw)?;
    }
    Ok(PathBuf::from(take_pwstr(raw)))
}

fn handle_state_changed(
    app_state: &tauri::AppHandle,
    id_state: &str,
    op: &ICoreWebView2DownloadOperation,
) -> windows::core::Result<()> {
    let mut state = COREWEBVIEW2_DOWNLOAD_STATE::default();
    unsafe {
        op.State(&mut state)?;
    }
    if state == COREWEBVIEW2_DOWNLOAD_STATE_IN_PROGRESS {
        let received = read_bytes_received(op);
        let total = read_total_bytes(op);
        set_download_resumed(app_state, id_state, received, total);
        return Ok(());
    }
    if state == COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED {
        unregister_operation(id_state);
        let op_uri = read_operation_uri(op)?;
        let result_path = read_operation_result_path(op)?;
        finish_download(
            app_state,
            DownloadFinishInfo {
                download_id: Some(id_state),
                raw_url: &op_uri,
                path: Some(&result_path),
                success: true,
                failure_message: None,
            },
        );
        return Ok(());
    }

    let mut reason = COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON::default();
    unsafe {
        let _ = op.InterruptReason(&mut reason);
    }
    if reason == COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_PAUSED {
        let received = read_bytes_received(op);
        let total = read_total_bytes(op);
        set_download_paused(app_state, id_state, received, total);
        return Ok(());
    }

    unregister_operation(id_state);
    let op_uri = read_operation_uri(op)?;
    let failure_reason = if reason == COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON_USER_CANCELED {
        Some("已取消".to_string())
    } else {
        Some("下载未完成或中断".to_string())
    };
    finish_download(
        app_state,
        DownloadFinishInfo {
            download_id: Some(id_state),
            raw_url: &op_uri,
            path: None,
            success: false,
            failure_message: failure_reason,
        },
    );
    Ok(())
}

fn wire_operation_listeners(
    app_handle: &tauri::AppHandle,
    download_id: String,
    operation: &ICoreWebView2DownloadOperation,
) {
    let app_progress = app_handle.clone();
    let id_progress = download_id.clone();
    let mut bytes_token: i64 = 0;
    unsafe {
        let _ = operation.add_BytesReceivedChanged(
            &BytesReceivedChangedEventHandler::create(Box::new(move |op, _| {
                if let Some(op) = op {
                    let received = read_bytes_received(&op);
                    let total = read_total_bytes(&op);
                    update_download_progress(&app_progress, &id_progress, received, total);
                }
                Ok(())
            })),
            &mut bytes_token,
        );
    }

    let app_state = app_handle.clone();
    let mut state_token: i64 = 0;
    unsafe {
        let _ = operation.add_StateChanged(
            &StateChangedEventHandler::create(Box::new(move |op, _| {
                if let Some(op) = op {
                    return handle_state_changed(&app_state, &download_id, &op);
                }
                Ok(())
            })),
            &mut state_token,
        );
    }
}

pub(super) fn attach_download_handler(app: &tauri::AppHandle, window: &tauri::WebviewWindow) {
    let app_handle = app.clone();
    let _ = window.with_webview(move |platform_webview| {
        let controller = platform_webview.controller();
        unsafe {
            let Ok(core) = controller.CoreWebView2() else {
                return;
            };
            let Ok(webview4) = core.cast::<ICoreWebView2_4>() else {
                return;
            };
            let mut token: i64 = 0;
            let _ = webview4.add_DownloadStarting(
                &DownloadStartingEventHandler::create(Box::new(move |_, args| {
                    let Some(args) = args else {
                        return Ok(());
                    };
                    let operation = args.DownloadOperation()?;
                    let uri = read_operation_uri(&operation)?;
                    let suggested_path = {
                        let mut raw = PWSTR::null();
                        args.ResultFilePath(&mut raw)?;
                        PathBuf::from(take_pwstr(raw))
                    };
                    let initial_total = read_total_bytes(&operation);

                    let Some((download_id, final_path)) =
                        begin_download(&app_handle, &uri, &suggested_path, initial_total)
                    else {
                        args.SetCancel(true)?;
                        return Ok(());
                    };

                    let target_hstring = HSTRING::from(normalize_explorer_path(&final_path));
                    args.SetResultFilePath(&target_hstring)?;
                    args.SetHandled(true)?;

                    register_operation(download_id.clone(), operation.clone());
                    wire_operation_listeners(&app_handle, download_id, &operation);
                    Ok(())
                })),
                &mut token,
            );
        }
    });
}
