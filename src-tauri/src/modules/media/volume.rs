use serde::Serialize;
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use tauri::{AppHandle, Emitter, Manager, State};

#[cfg(windows)]
use windows::{
    core::implement,
    Win32::{
        Media::Audio::{
            eMultimedia, eRender,
            Endpoints::{
                IAudioEndpointVolume, IAudioEndpointVolumeCallback,
                IAudioEndpointVolumeCallback_Impl,
            },
            IMMDeviceEnumerator, MMDeviceEnumerator, AUDIO_VOLUME_NOTIFICATION_DATA,
        },
        System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED},
    },
};

/// Состояние системной громкости Windows (Core Audio)
#[derive(Debug, Clone, Serialize, Default, PartialEq, Eq)]
pub struct VolumePayload {
    pub level: u8,
    pub muted: bool,
}

pub enum VolumeCommand {
    SetLevel(u8),
    ToggleMute,
}

/// Состояние громкости для Tauri-команд
pub struct VolumeState {
    pub latest: Arc<Mutex<VolumePayload>>,
    pub cmd_tx: Mutex<Option<mpsc::Sender<VolumeCommand>>>,
}

impl Default for VolumeState {
    fn default() -> Self {
        Self {
            latest: Arc::new(Mutex::new(VolumePayload {
                level: 50,
                muted: false,
            })),
            cmd_tx: Mutex::new(None),
        }
    }
}

#[tauri::command]
pub fn get_volume(state: State<'_, VolumeState>) -> VolumePayload {
    state.latest.lock().map(|g| g.clone()).unwrap_or_default()
}

#[tauri::command]
pub fn set_volume(state: State<'_, VolumeState>, level: u8) {
    if let Ok(guard) = state.cmd_tx.lock() {
        if let Some(tx) = guard.as_ref() {
            let _ = tx.send(VolumeCommand::SetLevel(level.min(100)));
        }
    }
}

#[tauri::command]
pub fn toggle_mute(state: State<'_, VolumeState>) {
    if let Ok(guard) = state.cmd_tx.lock() {
        if let Some(tx) = guard.as_ref() {
            let _ = tx.send(VolumeCommand::ToggleMute);
        }
    }
}

#[cfg(windows)]
#[implement(IAudioEndpointVolumeCallback)]
struct VolumeCallback {
    app: AppHandle,
    latest: Arc<Mutex<VolumePayload>>,
}

#[cfg(windows)]
impl IAudioEndpointVolumeCallback_Impl for VolumeCallback_Impl {
    fn OnNotify(&self, pnotify: *mut AUDIO_VOLUME_NOTIFICATION_DATA) -> windows::core::Result<()> {
        if pnotify.is_null() {
            return Ok(());
        }
        let data = unsafe { &*pnotify };
        let level = (data.fMasterVolume * 100.0).round().clamp(0.0, 100.0) as u8;
        let muted = data.bMuted.as_bool();
        let next = VolumePayload { level, muted };

        let mut changed = false;
        if let Ok(mut guard) = self.latest.lock() {
            if *guard != next {
                *guard = next.clone();
                changed = true;
            }
        }
        if changed {
            let _ = self.app.emit("island:volume-update", &next);
        }
        Ok(())
    }
}

/// Запускает event-driven интеграцию с Core Audio (IAudioEndpointVolume)
#[cfg(windows)]
pub fn start_volume_listener(app: AppHandle) {
    let (tx, rx) = mpsc::channel::<VolumeCommand>();
    let latest_arc = {
        let state = app.state::<VolumeState>();
        if let Ok(mut guard) = state.cmd_tx.lock() {
            *guard = Some(tx);
        }
        Arc::clone(&state.latest)
    };

    thread::spawn(move || {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }

        let callback: IAudioEndpointVolumeCallback = VolumeCallback {
            app: app.clone(),
            latest: Arc::clone(&latest_arc),
        }
        .into();

        let mut endpoint = bind_default_endpoint(&callback, &app, &latest_arc);

        while let Ok(cmd) = rx.recv() {
            if endpoint.is_none() {
                endpoint = bind_default_endpoint(&callback, &app, &latest_arc);
            }

            let Some(ref ep) = endpoint else {
                continue;
            };

            let res = match cmd {
                VolumeCommand::SetLevel(lvl) => {
                    let scalar = (lvl.min(100) as f32) / 100.0;
                    unsafe {
                        let _ = ep.SetMute(false, std::ptr::null());
                        ep.SetMasterVolumeLevelScalar(scalar, std::ptr::null())
                    }
                }
                VolumeCommand::ToggleMute => unsafe {
                    let muted = ep.GetMute().map(|b| b.as_bool()).unwrap_or(false);
                    ep.SetMute(!muted, std::ptr::null())
                },
            };

            // Если устройство вывода сменилось, переподключаемся к новому дефолтному
            if res.is_err() {
                unsafe {
                    let _ = ep.UnregisterControlChangeNotify(&callback);
                }
                endpoint = bind_default_endpoint(&callback, &app, &latest_arc);
            }
        }

        if let Some(ref ep) = endpoint {
            unsafe {
                let _ = ep.UnregisterControlChangeNotify(&callback);
            }
        }
    });
}

#[cfg(not(windows))]
pub fn start_volume_listener(_app: AppHandle) {}

#[cfg(windows)]
fn bind_default_endpoint(
    callback: &IAudioEndpointVolumeCallback,
    app: &AppHandle,
    latest: &Arc<Mutex<VolumePayload>>,
) -> Option<IAudioEndpointVolume> {
    let enumerator: IMMDeviceEnumerator =
        unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()? };
    let device = unsafe { enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia).ok()? };
    let endpoint: IAudioEndpointVolume = unsafe { device.Activate(CLSCTX_ALL, None).ok()? };

    let level = unsafe { endpoint.GetMasterVolumeLevelScalar().ok() }
        .map(|s| (s * 100.0).round().clamp(0.0, 100.0) as u8)
        .unwrap_or(50);
    let muted = unsafe { endpoint.GetMute().ok() }
        .map(|b| b.as_bool())
        .unwrap_or(false);

    let initial = VolumePayload { level, muted };
    if let Ok(mut guard) = latest.lock() {
        *guard = initial.clone();
    }
    let _ = app.emit("island:volume-update", &initial);

    unsafe {
        let _ = endpoint.RegisterControlChangeNotify(callback);
    }

    Some(endpoint)
}
