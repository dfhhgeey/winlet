mod core;
mod i18n;
mod modules;
mod settings;

use crate::core::hit_test::{
    set_gaze_enabled_for_app, set_visibility_mode_for_app, start_cursor_tracker, update_hit_region,
    HitRegionState,
};
use crate::core::tray::{
    get_island_hidden, open_settings_window, setup_tray, toggle_island_visible_cmd, TrayState,
};
use crate::core::updater::{
    check_for_updates, get_update_state, install_available_update, start_update_checker,
    UpdaterState,
};
use crate::core::window::{
    acquire_single_instance, center_window_top_for_app, configure_island_window, list_monitors,
    recenter_island, set_window_focusable, start_display_watcher, start_island_drag,
    LastForegroundHwnd,
};
use crate::modules::agents::{
    clear_agents_history, get_agents_state, install_opencode_plugin, resolve_agent_decision,
    start_agents_hook_server, uninstall_opencode_plugin, AgentsBridgeState,
};
use crate::modules::chat::gemini::{
    gemini_cancel_generation, gemini_list_models, gemini_pick_images,
    gemini_read_clipboard_image, gemini_send_message,
};
use crate::modules::chat::{
    hide_chat_webviews, navigate_chat_webview, new_chat_webview, open_chat_in_browser,
    paste_clipboard_into_chat, reload_chat_webview, show_chat_webview, ChatState,
};
use crate::modules::clipboard::{
    clear_clipboard_history, delete_clipboard_item, get_clipboard_history, paste_clipboard_item,
    start_clipboard_listener, toggle_pin_clipboard_item, ClipboardState,
};
use crate::modules::command::currency::CurrencyRatesState;
use crate::modules::command::search::AppIndexState;
use crate::modules::command::timers::TimerState;
use crate::modules::command::{
    add_timer, cancel_timer, get_active_timers, get_brightness, get_currency_rates,
    hide_command_palette, launch_command_path, open_command_palette, run_command_island_action,
    search_command_items, set_brightness,
};
use crate::modules::control::{
    get_control_live_metrics, get_control_snapshot, open_windows_settings, set_app_session_volume,
    set_monitor_brightness, toggle_app_session_mute, toggle_bluetooth_radio, toggle_wifi_radio,
    ControlState,
};
use crate::modules::indicators::{get_pill_indicators, start_indicators_monitor, IndicatorsState};
use crate::modules::launcher::{
    action_open_terminal, action_screenshot_fullscreen, add_shortcuts_from_paths,
    ensure_shortcut_icons, get_shortcuts, launch_shortcut, pick_and_add_shortcut,
    pick_custom_shortcut_entry, remove_shortcut, reorder_shortcuts,
};
use crate::modules::media::{
    fetch_lyrics, get_media_state, get_volume, media_next, media_play_pause, media_prev,
    media_seek, set_volume, start_audio_meter, start_media_listener, start_volume_listener,
    toggle_mute, LyricsCache, MediaState, VolumeState,
};
use crate::modules::notes::{get_notes_data, save_notes_data, NotesState};
use crate::modules::phone::{
    get_phone_status, phone_clear_items, phone_copy_text, phone_open_receive_dir,
    phone_pick_and_share_files, phone_remove_item, phone_share_clipboard, phone_share_from_shelf,
    phone_share_text, start_phone_server, stop_phone_server, PhoneBridgeState,
};
use crate::modules::recorder::{
    cancel_screen_recording, get_recording_state, start_screen_recording, stop_screen_recording,
    RecorderState,
};
use crate::modules::screenshot::hotkey::start_hotkey_listener;
use crate::modules::screenshot::{
    cleanup_overlay_state, close_pin_window, close_screenshot_overlay, complete_color_picker,
    complete_screenshot_region, get_overlay_metadata, get_overlay_screenshot, get_pinned_image,
    open_external_target, remove_pin_image, run_ocr_selection, run_qr_selection,
    start_screenshot_overlay, PinImageState, ScreenshotState,
};
use crate::modules::shelf::{
    add_shelf_items_from_paths, are_all_shortcut_paths, clear_shelf_items,
    copy_shelf_file_to_clipboard, get_shelf_items, pick_and_add_shelf_files, remove_shelf_item,
    reveal_shelf_file, set_shelf_tab_active, start_shelf_drag, ShelfState,
};
use crate::modules::stats::bluetooth::start_bluetooth_monitor;
use crate::modules::stats::{get_disks_info, get_system_stats, start_stats_poller, StatsState};
use crate::modules::text_tools::translate::TranslationServiceState;
use crate::modules::text_tools::{
    copy_text_to_clipboard, paste_text_to_previous_window, read_system_clipboard_text,
    translate_text,
};
use crate::modules::voice::{fix_selection_layout, start_voice_typing};
use crate::modules::weather::{
    get_weather, refresh_weather, search_weather_cities, start_weather_poller, WeatherState,
};
use crate::modules::widgets::{
    widgets_cancel_power_timer, widgets_clean_temp_files, widgets_empty_recycle_bin,
    widgets_get_cleanup_stats, widgets_get_crypto_rates, widgets_get_gpu_status,
    widgets_get_local_ports, widgets_get_power_timer, widgets_get_steam_hub,
    widgets_get_top_processes, widgets_kill_process, widgets_list_audio_outputs,
    widgets_run_macro, widgets_set_audio_output, widgets_start_power_timer, WidgetsState,
};
use crate::settings::{
    get_config, get_storage_info, load_config, open_data_dir, update_chat_config,
    update_clipboard_config, update_general_settings, update_pill_config,
    update_screenshot_config, update_tabs_config, update_weather_config,
};
use std::sync::Mutex;
use tauri::{DragDropEvent, Emitter, Manager, WindowEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Защита от запуска второго экземпляра: при дубле активируем существующий остров и выходим
    let Some(single_instance_guard) = acquire_single_instance() else {
        return;
    };

    let config = load_config();
    let initial_gaze_enabled = config.pill_skin != "none";
    let initial_visibility_mode = config.visibility_mode.clone();

    tauri::Builder::default()
        .manage(single_instance_guard)
        .manage(HitRegionState::default())
        .manage(TrayState::default())
        .manage(UpdaterState::default())
        .manage(LastForegroundHwnd::default())
        .manage(StatsState::default())
        .manage(MediaState::default())
        .manage(VolumeState::default())
        .manage(LyricsCache::default())
        .manage(WeatherState::default())
        .manage(ClipboardState::default())
        .manage(ScreenshotState::default())
        .manage(PinImageState::default())
        .manage(RecorderState::default())
        .manage(TranslationServiceState::default())
        .manage(ChatState::default())
        .manage(AppIndexState::default())
        .manage(CurrencyRatesState::default())
        .manage(TimerState::default())
        .manage(ShelfState::default())
        .manage(NotesState::default())
        .manage(ControlState::default())
        .manage(IndicatorsState::default())
        .manage(PhoneBridgeState::default())
        .manage(AgentsBridgeState::default())
        .manage(WidgetsState::default())
        .manage(Mutex::new(config))
        .setup(move |app| {
            set_gaze_enabled_for_app(app.handle(), initial_gaze_enabled);
            set_visibility_mode_for_app(app.handle(), &initial_visibility_mode);
            if let Some(window) = app.get_webview_window("island") {
                if let Err(err) = configure_island_window(app.handle(), &window) {
                    eprintln!("Failed to configure island window: {err}");
                }
            }
            if let Err(err) = setup_tray(app.handle()) {
                eprintln!("Failed to setup tray icon: {err}");
            }
            ensure_shortcut_icons(app.handle());
            start_display_watcher(app.handle().clone());
            start_cursor_tracker(app.handle().clone());
            start_stats_poller(app.handle().clone());
            start_bluetooth_monitor(app.handle().clone());
            start_media_listener(app.handle().clone());
            start_audio_meter(app.handle().clone());
            start_volume_listener(app.handle().clone());
            start_weather_poller(app.handle().clone());
            start_clipboard_listener(app.handle().clone());
            start_hotkey_listener(app.handle().clone());
            start_indicators_monitor(app.handle().clone());
            start_agents_hook_server(app.handle().clone());
            start_update_checker(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            let label = window.label();
            if label == "screenshot-overlay" {
                if let WindowEvent::Destroyed = event {
                    cleanup_overlay_state(window.app_handle());
                }
                return;
            }
            if label.starts_with("pin-") {
                if let WindowEvent::Destroyed = event {
                    remove_pin_image(window.app_handle(), label);
                }
                return;
            }
            if label != "island" {
                return;
            }
            if let WindowEvent::ScaleFactorChanged { .. } = event {
                let app_handle = window.app_handle().clone();
                let app_for_main = app_handle.clone();
                let _ = app_handle.run_on_main_thread(move || {
                    if let Some(win) = app_for_main.get_webview_window("island") {
                        let _ = center_window_top_for_app(&app_for_main, &win);
                        let _ = win.emit("island:display-changed", ());
                    }
                });
                return;
            }
            if let WindowEvent::DragDrop(drop_ev) = event {
                match drop_ev {
                    DragDropEvent::Enter { paths, .. } => {
                        let str_paths: Vec<String> = paths
                            .iter()
                            .filter_map(|p| p.to_str().map(str::to_string))
                            .collect();
                        let on_shelf = window
                            .app_handle()
                            .try_state::<ShelfState>()
                            .map(|s| s.active_tab_is_shelf.load(std::sync::atomic::Ordering::Relaxed))
                            .unwrap_or(false);
                        let target = if !on_shelf && are_all_shortcut_paths(&str_paths) {
                            "shortcuts"
                        } else {
                            "shelf"
                        };
                        let _ = window.emit(
                            "island:file-drag-hover",
                            serde_json::json!({ "hovering": true, "target": target }),
                        );
                    }
                    DragDropEvent::Over { .. } => {}
                    DragDropEvent::Leave => {
                        let _ = window.emit(
                            "island:file-drag-hover",
                            serde_json::json!({ "hovering": false, "target": "shelf" }),
                        );
                    }
                    DragDropEvent::Drop { paths, .. } => {
                        let _ = window.emit(
                            "island:file-drag-hover",
                            serde_json::json!({ "hovering": false, "target": "shelf" }),
                        );
                        let str_paths: Vec<String> = paths
                            .iter()
                            .filter_map(|p| p.to_str().map(str::to_string))
                            .collect();
                        let on_shelf = window
                            .app_handle()
                            .try_state::<ShelfState>()
                            .map(|s| s.active_tab_is_shelf.load(std::sync::atomic::Ordering::Relaxed))
                            .unwrap_or(false);

                        if !on_shelf && are_all_shortcut_paths(&str_paths) {
                            if let Ok(added) =
                                add_shortcuts_from_paths(window.app_handle(), str_paths)
                            {
                                if !added.is_empty() {
                                    let names: Vec<String> =
                                        added.into_iter().map(|s| s.name).collect();
                                    let _ = window.emit("island:shortcuts-added", names);
                                }
                            }
                        } else if let Ok(added) =
                            add_shelf_items_from_paths(window.app_handle(), str_paths)
                        {
                            if !added.is_empty() {
                                let names: Vec<String> =
                                    added.into_iter().map(|s| s.name).collect();
                                let _ = window.emit("island:shelf-added", names);
                            }
                        }
                    }
                    _ => {}
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            update_hit_region,
            set_window_focusable,
            recenter_island,
            start_island_drag,
            list_monitors,
            open_settings_window,
            get_island_hidden,
            toggle_island_visible_cmd,
            get_config,
            get_storage_info,
            open_data_dir,
            get_update_state,
            check_for_updates,
            install_available_update,
            update_general_settings,
            update_pill_config,
            update_weather_config,
            update_clipboard_config,
            update_screenshot_config,
            update_chat_config,
            get_clipboard_history,
            toggle_pin_clipboard_item,
            delete_clipboard_item,
            clear_clipboard_history,
            paste_clipboard_item,
            get_system_stats,
            get_media_state,
            media_play_pause,
            media_next,
            media_prev,
            media_seek,
            get_volume,
            set_volume,
            toggle_mute,
            fetch_lyrics,
            get_shortcuts,
            pick_and_add_shortcut,
            remove_shortcut,
            reorder_shortcuts,
            launch_shortcut,
            action_open_terminal,
            action_screenshot_fullscreen,
            get_weather,
            refresh_weather,
            search_weather_cities,
            start_screenshot_overlay,
            close_screenshot_overlay,
            get_overlay_metadata,
            get_overlay_screenshot,
            complete_screenshot_region,
            get_pinned_image,
            close_pin_window,
            run_ocr_selection,
            run_qr_selection,
            complete_color_picker,
            open_external_target,
            translate_text,
            copy_text_to_clipboard,
            read_system_clipboard_text,
            paste_text_to_previous_window,
            show_chat_webview,
            hide_chat_webviews,
            navigate_chat_webview,
            reload_chat_webview,
            new_chat_webview,
            paste_clipboard_into_chat,
            open_chat_in_browser,
            gemini_send_message,
            gemini_cancel_generation,
            gemini_list_models,
            gemini_pick_images,
            gemini_read_clipboard_image,
            get_recording_state,
            start_screen_recording,
            stop_screen_recording,
            cancel_screen_recording,
            open_command_palette,
            hide_command_palette,
            search_command_items,
            launch_command_path,
            get_currency_rates,
            get_active_timers,
            add_timer,
            cancel_timer,
            get_brightness,
            set_brightness,
            run_command_island_action,
            get_shelf_items,
            set_shelf_tab_active,
            pick_and_add_shelf_files,
            remove_shelf_item,
            clear_shelf_items,
            start_shelf_drag,
            copy_shelf_file_to_clipboard,
            reveal_shelf_file,
            get_notes_data,
            save_notes_data,
            get_control_snapshot,
            get_control_live_metrics,
            toggle_wifi_radio,
            toggle_bluetooth_radio,
            set_monitor_brightness,
            set_app_session_volume,
            toggle_app_session_mute,
            open_windows_settings,
            get_pill_indicators,
            get_phone_status,
            start_phone_server,
            stop_phone_server,
            phone_share_text,
            phone_share_clipboard,
            phone_pick_and_share_files,
            phone_share_from_shelf,
            phone_remove_item,
            phone_clear_items,
            phone_copy_text,
            phone_open_receive_dir,
            get_agents_state,
            resolve_agent_decision,
            install_opencode_plugin,
            uninstall_opencode_plugin,
            clear_agents_history,
            start_voice_typing,
            fix_selection_layout,
            update_tabs_config,
            get_disks_info,
            pick_custom_shortcut_entry,
            widgets_get_top_processes,
            widgets_kill_process,
            widgets_get_power_timer,
            widgets_start_power_timer,
            widgets_cancel_power_timer,
            widgets_get_cleanup_stats,
            widgets_empty_recycle_bin,
            widgets_clean_temp_files,
            widgets_list_audio_outputs,
            widgets_set_audio_output,
            widgets_get_gpu_status,
            widgets_get_local_ports,
            widgets_get_crypto_rates,
            widgets_run_macro,
            widgets_get_steam_hub,
        ])
        .run(tauri::generate_context!())
        .expect("error while running win-island");
}
