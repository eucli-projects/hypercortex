use std::sync::Arc;

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager,
};

use crate::fw_window::{show_and_focus, FwArgs, FwWindowState};

pub(crate) fn install_standalone_tray(
    app: &tauri::App,
    args: &FwArgs,
    window_state: Arc<FwWindowState>,
    on_quit: Arc<dyn Fn(tauri::AppHandle) + Send + Sync>,
) -> tauri::Result<()> {
    if args.launched {
        return Ok(());
    }

    let instance = crate::launch_config::current().instance();
    let show_label = match instance {
        Some(inst) => format!("显示窗口 ({inst})"),
        None => "显示窗口".to_string(),
    };
    let quit_label = match instance {
        Some(inst) => format!("退出 ({inst})"),
        None => "退出".to_string(),
    };

    let show = MenuItem::with_id(app, "show", &show_label, true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", &quit_label, true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &quit])?;
    let state_for_menu = window_state.clone();
    let state_for_click = window_state;

    let mut builder = TrayIconBuilder::new()
        .icon(
            app.default_window_icon()
                .expect("default window icon missing")
                .clone(),
        )
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id.as_ref() {
            "show" => {
                if let Some(window) = app.get_webview_window("main") {
                    show_and_focus(&window, &state_for_menu);
                }
            }
            "quit" => {
                on_quit(app.clone());
            }
            _ => {}
        })
        .on_tray_icon_event(move |tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                if let Some(window) = tray.app_handle().get_webview_window("main") {
                    show_and_focus(&window, &state_for_click);
                }
            }
        });

    if let Some(inst) = instance {
        builder = builder.tooltip(format!("HyperCortex ({inst})"));
    }

    let _tray = builder.build(app)?;

    Ok(())
}
