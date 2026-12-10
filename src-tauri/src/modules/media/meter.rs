use crate::modules::media::MediaState;
use crate::settings::AppConfig;
use serde::Serialize;
use std::sync::Mutex;
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

#[cfg(windows)]
use windows::Win32::{
    Media::Audio::{
        eMultimedia, eRender, Endpoints::IAudioMeterInformation, IMMDeviceEnumerator,
        MMDeviceEnumerator,
    },
    System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED},
};

/// Уровень громкости и детектор бита для пульсации края острова в такт музыке
#[derive(Debug, Clone, Serialize)]
pub struct AudioLevelPayload {
    /// Сглаженный уровень громкости вывода (0.0..=1.0)
    pub level: f32,
    /// Энергия пика/удара (beat kick, 0.0..=1.0)
    pub beat: f32,
}

#[cfg(windows)]
fn acquire_meter() -> Option<IAudioMeterInformation> {
    unsafe {
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
        let device = enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia).ok()?;
        device.Activate(CLSCTX_ALL, None).ok()
    }
}

/// Запускает лёгкий монитор пикового уровня Core Audio (IAudioMeterInformation).
/// Когда музыка на паузе или пульсация отключена в настройках — спит без опроса (0% CPU).
#[cfg(windows)]
pub fn start_audio_meter(app: AppHandle) {
    thread::spawn(move || {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }

        let mut meter: Option<IAudioMeterInformation> = None;
        let mut smoothed: f32 = 0.0;
        let mut avg_energy: f32 = 0.0;
        let mut last_sent_level: f32 = 0.0;
        let mut last_sent_beat: f32 = 0.0;
        let mut sent_zero = true;

        loop {
            let enabled = app
                .try_state::<Mutex<AppConfig>>()
                .and_then(|s| s.lock().ok().map(|c| c.music_pulse))
                .unwrap_or(true);

            let is_playing = app
                .try_state::<MediaState>()
                .and_then(|s| s.latest.lock().ok().map(|m| m.active && m.is_playing))
                .unwrap_or(false);

            if !enabled || !is_playing {
                meter = None;
                smoothed = 0.0;
                avg_energy = 0.0;
                if !sent_zero {
                    sent_zero = true;
                    last_sent_level = 0.0;
                    last_sent_beat = 0.0;
                    let _ = app.emit(
                        "island:audio-level",
                        AudioLevelPayload {
                            level: 0.0,
                            beat: 0.0,
                        },
                    );
                }
                thread::sleep(Duration::from_millis(800));
                continue;
            }

            if meter.is_none() {
                meter = acquire_meter();
            }

            let peak_res = meter
                .as_ref()
                .map(|m| unsafe { m.GetPeakValue() });

            let raw_peak = match peak_res {
                Some(Ok(v)) => v.clamp(0.0, 1.0),
                Some(Err(_)) => {
                    // Устройство вывода могло смениться — переподключимся на следующем тике
                    meter = None;
                    0.0
                }
                None => {
                    thread::sleep(Duration::from_millis(500));
                    continue;
                }
            };

            // Умеренное усиление кривой (gamma) для живого визуального отклика на средней громкости
            let shaped = raw_peak.powf(0.68).clamp(0.0, 1.0);
            smoothed = smoothed * 0.45 + shaped * 0.55;
            avg_energy = avg_energy * 0.88 + shaped * 0.12;
            let beat = ((shaped - avg_energy) * 2.8).clamp(0.0, 1.0);

            if (smoothed - last_sent_level).abs() > 0.018
                || (beat - last_sent_beat).abs() > 0.05
                || (smoothed < 0.01 && !sent_zero)
            {
                last_sent_level = smoothed;
                last_sent_beat = beat;
                sent_zero = smoothed < 0.01 && beat < 0.01;
                let _ = app.emit(
                    "island:audio-level",
                    AudioLevelPayload {
                        level: if sent_zero { 0.0 } else { smoothed },
                        beat: if sent_zero { 0.0 } else { beat },
                    },
                );
            }

            thread::sleep(Duration::from_millis(55));
        }
    });
}

#[cfg(not(windows))]
pub fn start_audio_meter(_app: AppHandle) {}
