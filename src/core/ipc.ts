import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getDefaultAppLanguage, tr } from './i18n';
import type {
  AgentDecisionItem,
  AgentsSnapshotPayload,
  AgentToastEvent,
  AppConfig,
  AppShortcut,
  AudioLevelPayload,
  AudioOutputInfo,
  ChatConfig,
  ChatRect,
  ChatStatusPayload,
  CitySearchResult,
  CleanTempResult,
  CleanupStats,
  ClipboardConfig,
  ClipboardCopiedEvent,
  ClipboardEntry,
  ColorPickedEvent,
  CommandSearchItem,
  ControlLiveUpdate,
  ControlSnapshot,
  CryptoRatesPayload,
  CurrencyRatesPayload,
  CursorGazePayload,
  DiskInfo,
  FileDragHoverPayload,
  GeminiChatMessage,
  GeminiChunkPayload,
  GeminiImageAttachment,
  GeminiModelInfo,
  GeneralSettingsUpdate,
  GpuStatusInfo,
  LayoutFixedEvent,
  LocalPortInfo,
  LyricsPayload,
  MacroRunResult,
  MediaStatePayload,
  MonitorEntry,
  NotesData,
  OcrResultEvent,
  PowerTimerStatus,
  ProcessInfo,
  OverlayMetadata,
  PhoneReceivedEvent,
  PhoneStatusPayload,
  PhoneTransferItem,
  PillIndicatorsPayload,
  PillWidgetsConfig,
  QrResultEvent,
  RadioToggleInfo,
  RecordingStatePayload,
  RegionCompleteAction,
  ScreenshotConfig,
  ScreenshotToastEvent,
  ScreenshotTool,
  ShelfItem,
  StorageInfo,
  PointerStateEvent,
  SteamHubPayload,
  SystemStatsPayload,
  TabsConfig,
  TimerEntry,
  TimerFiredPayload,
  TranslateResponse,
  UpdateInfoPayload,
  VolumePayload,
  WeatherConfig,
  WeatherPayload,
  WindowsToastEvent,
} from './types';

// Проверяет, запущен ли код внутри оболочки Tauri 2
export function isTauriEnv(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export const DEFAULT_TABS_CONFIG: TabsConfig = {
  order: ['home', 'weather', 'chat', 'clipboard', 'text', 'shelf', 'notes', 'calendar', 'control', 'phone'],
  hidden_tabs: [],
  home_widgets: [
    { id: 'home-player', kind: 'player_full', span: 'half', rows: 3, title: '', settings: {} },
    { id: 'home-tiles', kind: 'action_tiles', span: 'half', rows: 3, title: '', settings: {} },
    { id: 'home-dock', kind: 'shortcuts_dock', span: 'full', rows: 1, title: '', settings: {} },
  ],
  custom_tabs: [],
};

// Дефолтная конфигурация для отладки вне Tauri
export const DEFAULT_CONFIG: AppConfig = {
  language: getDefaultAppLanguage(),
  expand_mode: 'hover',
  visibility_mode: 'always',
  calendar_url: 'https://calendar.google.com/calendar/u/0/r',
  expand_delay_ms: 120,
  collapse_delay_ms: 400,
  animation_speed: 1.0,
  theme: 'obsidian',
  accent_color: '#60a5fa',
  pill_scale: 1.0,
  music_pulse: true,
  seasonal_mode: 'auto',
  pill_skin: 'cat',
  pill_skin_color: '',
  preferred_monitor: '',
  island_position: {
    anchor: 'center',
    offset_x: 0,
    offset_y: 0,
    floating: false,
    float_x: null,
    float_y: null,
    expand_up: false,
  },
  tabs: DEFAULT_TABS_CONFIG,
  toggle_island_hotkey: 'Ctrl+Shift+I',
  command_hotkey: 'Alt+Space',
  layout_fix_hotkey: 'Ctrl+Shift+L',
  voice_hotkey: 'Ctrl+Shift+M',
  autostart: false,
  pill: {
    show_battery: true,
    show_bluetooth: true,
    show_cpu: true,
    show_ram: true,
    show_network: false,
    metrics_interval_ms: 1500,
    show_privacy: true,
    show_keyboard: true,
    show_downloads: true,
    show_win_notifications: true,
    show_copied_badge: true,
    show_apps_status: true,
    show_pill_lyrics: true,
    show_currency: false,
    currency_pair: 'USD/RUB',
  },
  shortcuts: [],
  weather: {
    auto_location: true,
    manual_city: '',
    manual_lat: null,
    manual_lon: null,
    refresh_interval_min: 15,
  },
  clipboard: {
    max_items: 100,
    show_copy_notification: true,
    excluded_processes: ['KeePass.exe', 'KeePassXC.exe', '1Password.exe', 'Bitwarden.exe'],
  },
  screenshot: {
    region_hotkey: 'Ctrl+Shift+S',
  },
  chat: {
    providers: [
      { id: 'chatgpt', name: 'ChatGPT', url: 'https://chatgpt.com/' },
      { id: 'gemini', name: 'Gemini', url: 'https://gemini.google.com/app' },
      { id: 'deepseek', name: 'DeepSeek', url: 'https://chat.deepseek.com/' },
    ],
    active_provider_id: 'chatgpt',
    gemini_api_key: '',
    gemini_model: 'gemini-4-hydrogen',
  },
};

export const EMPTY_RECORDING: RecordingStatePayload = {
  recording: false,
  elapsed_sec: 0,
  width: 0,
  height: 0,
  fps: 30,
};

export const EMPTY_MEDIA: MediaStatePayload = {
  active: false,
  is_playing: false,
  title: '',
  artist: '',
  album: '',
  source_app: '',
  thumbnail: null,
  position_ms: 0,
  duration_ms: 0,
  can_seek: false,
  can_next: false,
  can_prev: false,
  timeline_updated_at_ms: 0,
  track_key: '',
};

// Передаёт в Rust актуальный прямоугольник активной зоны острова для hit-test
export async function updateHitRegion(
  x: number,
  y: number,
  width: number,
  height: number,
  expanded: boolean,
): Promise<void> {
  if (!isTauriEnv()) return;
  try {
    await invoke('update_hit_region', { x, y, width, height, expanded });
  } catch {
    // Игнорируем единичные ошибки при закрытии окна
  }
}

// Управляет способностью окна принимать фокус (для полей ввода)
export async function setWindowFocusable(focusable: boolean): Promise<void> {
  if (!isTauriEnv()) return;
  try {
    await invoke('set_window_focusable', { focusable });
  } catch {
    // Безопасный fallback
  }
}

// Загружает настройки из Rust-бэкенда
export async function getConfig(): Promise<AppConfig> {
  if (!isTauriEnv()) {
    return DEFAULT_CONFIG;
  }
  return invoke<AppConfig>('get_config');
}

// Сохраняет настройки виджетов пилюли в config.json
export async function updatePillConfig(pill: PillWidgetsConfig): Promise<AppConfig> {
  if (!isTauriEnv()) {
    return { ...DEFAULT_CONFIG, pill };
  }
  return invoke<AppConfig>('update_pill_config', { pill });
}

// Сохраняет настройки погоды/города и запускает обновление
export async function updateWeatherConfig(weather: WeatherConfig): Promise<AppConfig> {
  if (!isTauriEnv()) {
    return { ...DEFAULT_CONFIG, weather };
  }
  return invoke<AppConfig>('update_weather_config', { weather });
}

// Запрашивает текущий снимок системных метрик
export async function getSystemStats(): Promise<SystemStatsPayload> {
  if (!isTauriEnv()) {
    return {
      battery: null,
      bluetooth: [],
      cpu_percent: null,
      ram_percent: null,
      ram_used_gb: null,
      ram_total_gb: null,
      network: null,
    };
  }
  return invoke<SystemStatsPayload>('get_system_stats');
}

export async function listenPointerState(
  handler: (payload: PointerStateEvent) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<PointerStateEvent>('island:pointer-state', (event) => {
    handler(event.payload);
  });
}

export async function listenSystemStats(
  handler: (payload: SystemStatsPayload) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<SystemStatsPayload>('island:stats-update', (event) => {
    handler(event.payload);
  });
}

// --- Медиа (GSMTC) ---

export async function getMediaState(): Promise<MediaStatePayload> {
  if (!isTauriEnv()) return EMPTY_MEDIA;
  return invoke<MediaStatePayload>('get_media_state');
}

export async function listenMediaState(
  handler: (payload: MediaStatePayload) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<MediaStatePayload>('island:media-update', (event) => {
    handler(event.payload);
  });
}

export async function mediaPlayPause(): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('media_play_pause');
}

export async function mediaNext(): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('media_next');
}

export async function mediaPrev(): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('media_prev');
}

export async function mediaSeek(positionMs: number): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('media_seek', { positionMs: Math.max(0, Math.round(positionMs)) });
}

// --- Громкость (Core Audio) ---

export async function getVolume(): Promise<VolumePayload> {
  if (!isTauriEnv()) return { level: 50, muted: false };
  return invoke<VolumePayload>('get_volume');
}

export async function listenVolume(
  handler: (payload: VolumePayload) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<VolumePayload>('island:volume-update', (event) => {
    handler(event.payload);
  });
}

export async function setVolume(level: number): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('set_volume', { level: Math.max(0, Math.min(100, Math.round(level))) });
}

export async function toggleMute(): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('toggle_mute');
}

// --- Текст песни (LRCLIB) ---

export async function fetchLyrics(
  trackKey: string,
  title: string,
  artist: string,
  album: string,
  durationMs: number,
): Promise<LyricsPayload | null> {
  if (!isTauriEnv()) return null;
  try {
    return await invoke<LyricsPayload | null>('fetch_lyrics', {
      trackKey,
      title,
      artist,
      album,
      durationMs,
    });
  } catch {
    return null;
  }
}

// --- Лаунчер: ярлыки приложений и плитки-действия ---

export async function getShortcuts(): Promise<AppShortcut[]> {
  if (!isTauriEnv()) return [];
  return invoke<AppShortcut[]>('get_shortcuts');
}

export async function pickAndAddShortcut(): Promise<AppShortcut | null> {
  if (!isTauriEnv()) return null;
  return invoke<AppShortcut | null>('pick_and_add_shortcut');
}

export async function removeShortcut(id: string): Promise<AppShortcut[]> {
  if (!isTauriEnv()) return [];
  return invoke<AppShortcut[]>('remove_shortcut', { id });
}

export async function reorderShortcuts(ids: string[]): Promise<AppShortcut[]> {
  if (!isTauriEnv()) return [];
  return invoke<AppShortcut[]>('reorder_shortcuts', { ids });
}

export async function launchShortcut(path: string): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('launch_shortcut', { path });
}

export async function actionOpenTerminal(): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('action_open_terminal');
}

export async function actionScreenshotFullscreen(): Promise<[number, number]> {
  if (!isTauriEnv()) return [0, 0];
  return invoke<[number, number]>('action_screenshot_fullscreen');
}

export async function listenShortcutsUpdated(
  handler: (shortcuts: AppShortcut[]) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<AppShortcut[]>('island:shortcuts-updated', (event) => {
    handler(event.payload);
  });
}

export async function listenShortcutsAdded(
  handler: (names: string[]) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<string[]>('island:shortcuts-added', (event) => {
    handler(event.payload);
  });
}

export async function listenFileDragHover(
  handler: (payload: FileDragHoverPayload) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<FileDragHoverPayload | boolean>('island:file-drag-hover', (event) => {
    const p = event.payload;
    if (typeof p === 'boolean') {
      handler({ hovering: p, target: 'shortcuts' });
    } else {
      handler(p);
    }
  });
}

// --- Погода (Open-Meteo) ---

export async function getWeather(): Promise<WeatherPayload | null> {
  if (!isTauriEnv()) return null;
  return invoke<WeatherPayload | null>('get_weather');
}

export async function refreshWeather(): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('refresh_weather');
}

export async function searchWeatherCities(query: string): Promise<CitySearchResult[]> {
  if (!isTauriEnv()) return [];
  return invoke<CitySearchResult[]>('search_weather_cities', { query });
}

export async function listenWeatherUpdate(
  handler: (payload: WeatherPayload) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<WeatherPayload>('island:weather-update', (event) => {
    handler(event.payload);
  });
}

// --- Буфер обмена (Этап 6) ---

export async function getClipboardHistory(): Promise<ClipboardEntry[]> {
  if (!isTauriEnv()) return [];
  return invoke<ClipboardEntry[]>('get_clipboard_history');
}

export async function togglePinClipboardItem(id: string): Promise<ClipboardEntry[]> {
  if (!isTauriEnv()) return [];
  return invoke<ClipboardEntry[]>('toggle_pin_clipboard_item', { id });
}

export async function deleteClipboardItem(id: string): Promise<ClipboardEntry[]> {
  if (!isTauriEnv()) return [];
  return invoke<ClipboardEntry[]>('delete_clipboard_item', { id });
}

export async function clearClipboardHistory(includePinned = false): Promise<ClipboardEntry[]> {
  if (!isTauriEnv()) return [];
  return invoke<ClipboardEntry[]>('clear_clipboard_history', { includePinned });
}

export async function pasteClipboardItem(id: string): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('paste_clipboard_item', { id });
}

export async function updateClipboardConfig(clipboard: ClipboardConfig): Promise<AppConfig> {
  if (!isTauriEnv()) {
    throw new Error('Clipboard config update requires Tauri runtime');
  }
  return invoke<AppConfig>('update_clipboard_config', { clipboard });
}

export async function listenClipboardUpdated(
  handler: (entries: ClipboardEntry[]) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<ClipboardEntry[]>('clipboard:updated', (event) => {
    handler(event.payload);
  });
}

export async function listenClipboardCopied(
  handler: (payload: ClipboardCopiedEvent) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<ClipboardCopiedEvent>('clipboard:copied', (event) => {
    handler(event.payload);
  });
}

// --- Скриншоты, редактор, OCR, QR, пипетка (Этап 7) ---

export async function startScreenshotOverlay(tool: ScreenshotTool): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('start_screenshot_overlay', { tool });
}

export async function closeScreenshotOverlay(): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('close_screenshot_overlay');
}

export async function getOverlayMetadata(): Promise<OverlayMetadata> {
  return invoke<OverlayMetadata>('get_overlay_metadata');
}

export async function getOverlayScreenshot(): Promise<ArrayBuffer> {
  return invoke<ArrayBuffer>('get_overlay_screenshot');
}

export async function completeScreenshotRegion(
  action: RegionCompleteAction,
  pngBase64: string,
  cropX: number,
  cropY: number,
  cropW: number,
  cropH: number,
): Promise<void> {
  await invoke('complete_screenshot_region', {
    action,
    pngBase64,
    cropX,
    cropY,
    cropW,
    cropH,
  });
}

export async function getPinnedImage(id: string): Promise<ArrayBuffer> {
  return invoke<ArrayBuffer>('get_pinned_image', { id });
}

export async function closePinWindow(label: string): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('close_pin_window', { label });
}

export async function runOcrSelection(
  x: number,
  y: number,
  w: number,
  h: number,
): Promise<void> {
  await invoke('run_ocr_selection', { x, y, w, h });
}

export async function runQrSelection(region: [number, number, number, number] | null): Promise<void> {
  await invoke('run_qr_selection', { region });
}

export async function completeColorPicker(r: number, g: number, b: number): Promise<void> {
  await invoke('complete_color_picker', { r, g, b });
}

export async function openExternalTarget(target: string): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('open_external_target', { target });
}

export async function updateScreenshotConfig(screenshot: ScreenshotConfig): Promise<AppConfig> {
  if (!isTauriEnv()) {
    throw new Error('Screenshot config update requires Tauri runtime');
  }
  return invoke<AppConfig>('update_screenshot_config', { screenshot });
}

export async function listenScreenshotToast(
  handler: (payload: ScreenshotToastEvent) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<ScreenshotToastEvent>('island:screenshot-toast', (event) => {
    handler(event.payload);
  });
}

export async function listenOcrResult(
  handler: (payload: OcrResultEvent) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<OcrResultEvent>('island:ocr-result', (event) => {
    handler(event.payload);
  });
}

export async function listenQrResult(
  handler: (payload: QrResultEvent) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<QrResultEvent>('island:qr-result', (event) => {
    handler(event.payload);
  });
}

export async function listenColorPicked(
  handler: (payload: ColorPickedEvent) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<ColorPickedEvent>('island:color-picked', (event) => {
    handler(event.payload);
  });
}

export async function listenForceCollapse(handler: () => void): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen('island:force-collapse', () => {
    handler();
  });
}

// --- Инструменты текста и переводчик (Этап 8) ---

export async function translateText(
  text: string,
  sourceLang: string,
  targetLang: string,
): Promise<TranslateResponse> {
  if (!isTauriEnv()) {
    throw new Error(tr('Перевод доступен в приложении Win Island', 'Translation is available inside Win Island'));
  }
  return invoke<TranslateResponse>('translate_text', {
    text,
    sourceLang,
    targetLang,
  });
}

export async function copyTextToClipboard(text: string): Promise<void> {
  if (!isTauriEnv()) {
    await navigator.clipboard.writeText(text);
    return;
  }
  await invoke('copy_text_to_clipboard', { text });
}

export async function readSystemClipboardText(): Promise<string | null> {
  if (!isTauriEnv()) {
    return (await navigator.clipboard.readText()) || null;
  }
  return invoke<string | null>('read_system_clipboard_text');
}

export async function pasteTextToPreviousWindow(text: string): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('paste_text_to_previous_window', { text });
}

// --- Встроенный веб-чат ИИ (Этап 9a) ---

export async function updateChatConfig(chat: ChatConfig): Promise<AppConfig> {
  if (!isTauriEnv()) {
    return { ...DEFAULT_CONFIG, chat };
  }
  return invoke<AppConfig>('update_chat_config', { chat });
}

export async function showChatWebview(
  providerId: string,
  rect: ChatRect,
): Promise<ChatStatusPayload> {
  if (!isTauriEnv()) {
    return {
      provider_id: providerId,
      status: 'error',
      message: tr('Встроенный WebView2 доступен только внутри Win Island', 'Embedded WebView2 is only available inside Win Island'),
      current_url: null,
    };
  }
  return invoke<ChatStatusPayload>('show_chat_webview', { providerId, rect });
}

export async function hideChatWebviews(): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('hide_chat_webviews');
}

export async function reloadChatWebview(providerId: string, rect: ChatRect): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('reload_chat_webview', { providerId, rect });
}

export async function newChatWebview(providerId: string, rect: ChatRect): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('new_chat_webview', { providerId, rect });
}

export async function pasteClipboardIntoChat(providerId: string): Promise<string> {
  if (!isTauriEnv()) return '';
  return invoke<string>('paste_clipboard_into_chat', { providerId });
}

export async function openChatInBrowser(providerId: string): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('open_chat_in_browser', { providerId });
}

export async function listenChatStatus(
  handler: (payload: ChatStatusPayload) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<ChatStatusPayload>('chat:status', (event) => {
    handler(event.payload);
  });
}

export async function geminiSendMessage(
  requestId: string,
  messages: GeminiChatMessage[],
  model?: string,
): Promise<void> {
  if (!isTauriEnv()) {
    throw new Error(tr('Gemini API доступен внутри Win Island', 'Gemini API is available inside Win Island'));
  }
  await invoke('gemini_send_message', { requestId, messages, model });
}

export async function geminiCancelGeneration(): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('gemini_cancel_generation');
}

export async function geminiListModels(): Promise<GeminiModelInfo[]> {
  if (!isTauriEnv()) return [];
  return invoke<GeminiModelInfo[]>('gemini_list_models');
}

export async function geminiPickImages(): Promise<GeminiImageAttachment[]> {
  if (!isTauriEnv()) return [];
  return invoke<GeminiImageAttachment[]>('gemini_pick_images');
}

export async function geminiReadClipboardImage(): Promise<GeminiImageAttachment | null> {
  if (!isTauriEnv()) return null;
  return invoke<GeminiImageAttachment | null>('gemini_read_clipboard_image');
}

export async function listenGeminiChunk(
  handler: (payload: GeminiChunkPayload) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<GeminiChunkPayload>('chat:gemini-chunk', (event) => {
    handler(event.payload);
  });
}

// --- Запись экрана (Этап 10) ---

export async function getRecordingState(): Promise<RecordingStatePayload> {
  if (!isTauriEnv()) return EMPTY_RECORDING;
  return invoke<RecordingStatePayload>('get_recording_state');
}

export async function startScreenRecording(
  region: [number, number, number, number] | null,
  fps = 30,
): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('start_screen_recording', { region, fps });
}

export async function stopScreenRecording(): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('stop_screen_recording');
}

export async function cancelScreenRecording(): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('cancel_screen_recording');
}

export async function listenRecordingState(
  handler: (payload: RecordingStatePayload) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<RecordingStatePayload>('island:recording-state', (event) => {
    handler(event.payload);
  });
}

// --- Настройки, трей, автозапуск и глобальная синхронизация (Этап 11) ---

export async function openSettingsWindow(): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('open_settings_window');
}

export async function recenterIsland(): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('recenter_island');
}

export async function getStorageInfo(): Promise<StorageInfo> {
  if (!isTauriEnv()) {
    return { path: '%APPDATA%\\win-island', portable: false };
  }
  return invoke<StorageInfo>('get_storage_info');
}

export async function openDataDir(): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('open_data_dir');
}

export async function navigateChatWebview(
  providerId: string,
  url: string,
): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('navigate_chat_webview', { providerId, url });
}

export async function startIslandDrag(): Promise<AppConfig | null> {
  if (!isTauriEnv()) return null;
  return invoke<AppConfig>('start_island_drag');
}

export async function listenOutsideClick(
  handler: () => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen('island:outside-click', () => {
    handler();
  });
}

export async function getIslandHidden(): Promise<boolean> {
  if (!isTauriEnv()) return false;
  return invoke<boolean>('get_island_hidden');
}

export async function toggleIslandVisible(): Promise<boolean> {
  if (!isTauriEnv()) return false;
  return invoke<boolean>('toggle_island_visible_cmd');
}

export async function updateTabsConfig(tabs: TabsConfig): Promise<AppConfig> {
  if (!isTauriEnv()) {
    return { ...DEFAULT_CONFIG, tabs };
  }
  return invoke<AppConfig>('update_tabs_config', { tabs });
}

export async function updateGeneralSettings(
  update: GeneralSettingsUpdate,
): Promise<AppConfig> {
  if (!isTauriEnv()) {
    return { ...DEFAULT_CONFIG, ...update };
  }
  return invoke<AppConfig>('update_general_settings', { update });
}

export async function listenConfigUpdated(
  handler: (config: AppConfig) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<AppConfig>('island:config-updated', (event) => {
    handler(event.payload);
  });
}

export async function listenVisibilityChanged(
  handler: (hidden: boolean) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<boolean>('island:visibility-changed', (event) => {
    handler(event.payload);
  });
}

// --- Командная строка по Alt+Space (Этап 12) ---

export async function openCommandPalette(): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('open_command_palette');
}

export async function hideCommandPalette(): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('hide_command_palette');
}

export async function searchCommandItems(query: string): Promise<CommandSearchItem[]> {
  if (!isTauriEnv()) return [];
  return invoke<CommandSearchItem[]>('search_command_items', { query });
}

export async function launchCommandPath(
  path: string,
  revealInFolder = false,
): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('launch_command_path', { path, revealInFolder });
}

export async function getCurrencyRates(): Promise<CurrencyRatesPayload> {
  return invoke<CurrencyRatesPayload>('get_currency_rates');
}

export async function getActiveTimers(): Promise<TimerEntry[]> {
  if (!isTauriEnv()) return [];
  return invoke<TimerEntry[]>('get_active_timers');
}

export async function addTimer(
  label: string,
  durationSec: number,
  isReminder: boolean,
): Promise<TimerEntry> {
  return invoke<TimerEntry>('add_timer', { label, durationSec, isReminder });
}

export async function cancelTimer(id: string): Promise<TimerEntry[]> {
  if (!isTauriEnv()) return [];
  return invoke<TimerEntry[]>('cancel_timer', { id });
}

export async function getBrightness(): Promise<number | null> {
  if (!isTauriEnv()) return null;
  return invoke<number | null>('get_brightness');
}

export async function setBrightness(percent: number): Promise<number> {
  return invoke<number>('set_brightness', { percent });
}

export async function runCommandIslandAction(action: string): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('run_command_island_action', { action });
}

export async function listenCommandOpened(handler: () => void): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen('command:opened', () => {
    handler();
  });
}

export async function listenTimersUpdated(
  handler: (timers: TimerEntry[]) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<TimerEntry[]>('island:timers-updated', (event) => {
    handler(event.payload);
  });
}

export async function listenTimerFired(
  handler: (payload: TimerFiredPayload) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<TimerFiredPayload>('island:timer-fired', (event) => {
    handler(event.payload);
  });
}

// --- Полка файлов и вкладка «Заметки» (Этап 13) ---

export async function getShelfItems(): Promise<ShelfItem[]> {
  if (!isTauriEnv()) return [];
  return invoke<ShelfItem[]>('get_shelf_items');
}

export async function setShelfTabActive(active: boolean): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('set_shelf_tab_active', { active });
}

export async function pickAndAddShelfFiles(): Promise<ShelfItem[]> {
  if (!isTauriEnv()) return [];
  return invoke<ShelfItem[]>('pick_and_add_shelf_files');
}

export async function removeShelfItem(id: string): Promise<ShelfItem[]> {
  if (!isTauriEnv()) return [];
  return invoke<ShelfItem[]>('remove_shelf_item', { id });
}

export async function clearShelfItems(): Promise<ShelfItem[]> {
  if (!isTauriEnv()) return [];
  return invoke<ShelfItem[]>('clear_shelf_items');
}

export async function startShelfDrag(paths: string[]): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('start_shelf_drag', { paths });
}

export async function copyShelfFileToClipboard(path: string): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('copy_shelf_file_to_clipboard', { path });
}

export async function revealShelfFile(path: string): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('reveal_shelf_file', { path });
}

export async function listenShelfUpdated(
  handler: (items: ShelfItem[]) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<ShelfItem[]>('island:shelf-updated', (event) => {
    handler(event.payload);
  });
}

export async function listenShelfAdded(
  handler: (names: string[]) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<string[]>('island:shelf-added', (event) => {
    handler(event.payload);
  });
}

export async function getNotesData(): Promise<NotesData> {
  if (!isTauriEnv()) {
    return {
      folders: [{ id: 'general', name: tr('Общее', 'General') }],
      notes: [],
    };
  }
  return invoke<NotesData>('get_notes_data');
}

export async function saveNotesData(data: NotesData): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('save_notes_data', { data });
}

// --- Вкладка «Управление» (Этап 14) ---

export async function getControlSnapshot(): Promise<ControlSnapshot | null> {
  if (!isTauriEnv()) return null;
  return invoke<ControlSnapshot>('get_control_snapshot');
}

export async function getControlLiveMetrics(): Promise<ControlLiveUpdate | null> {
  if (!isTauriEnv()) return null;
  return invoke<ControlLiveUpdate>('get_control_live_metrics');
}

export async function getDisksInfo(): Promise<DiskInfo[]> {
  if (!isTauriEnv()) return [];
  return invoke<DiskInfo[]>('get_disks_info');
}

export async function pickCustomShortcutEntry(): Promise<AppShortcut | null> {
  if (!isTauriEnv()) return null;
  return invoke<AppShortcut | null>('pick_custom_shortcut_entry');
}

export async function toggleWifiRadio(enable: boolean): Promise<RadioToggleInfo> {
  if (!isTauriEnv()) {
    throw new Error(tr('Требуется среда Tauri', 'Tauri runtime required'));
  }
  return invoke<RadioToggleInfo>('toggle_wifi_radio', { enable });
}

export async function toggleBluetoothRadio(enable: boolean): Promise<RadioToggleInfo> {
  if (!isTauriEnv()) {
    throw new Error(tr('Требуется среда Tauri', 'Tauri runtime required'));
  }
  return invoke<RadioToggleInfo>('toggle_bluetooth_radio', { enable });
}

export async function setMonitorBrightness(monitorId: string, percent: number): Promise<number> {
  if (!isTauriEnv()) return percent;
  return invoke<number>('set_monitor_brightness', { monitorId, percent });
}

export async function setAppSessionVolume(sessionKey: string, volume: number): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('set_app_session_volume', { sessionKey, volume });
}

export async function toggleAppSessionMute(sessionKey: string): Promise<boolean> {
  if (!isTauriEnv()) return false;
  return invoke<boolean>('toggle_app_session_mute', { sessionKey });
}

export async function openWindowsSettings(uri: string): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('open_windows_settings', { uri });
}

// --- Индикаторы в пилюле (Этап 15) ---

export const EMPTY_INDICATORS: PillIndicatorsPayload = {
  privacy: { mic_active: false, mic_apps: [], cam_active: false, cam_apps: [] },
  keyboard: { layout: 'EN', caps_lock: false },
  download: null,
  steam: { running: false, game_name: null, download: null },
  obs: { running: false, state: 'idle' },
};

export async function getPillIndicators(): Promise<PillIndicatorsPayload> {
  if (!isTauriEnv()) return EMPTY_INDICATORS;
  return invoke<PillIndicatorsPayload>('get_pill_indicators');
}

export async function listenIndicatorsUpdate(
  handler: (payload: PillIndicatorsPayload) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<PillIndicatorsPayload>('island:indicators-update', (event) => {
    handler(event.payload);
  });
}

export async function listenWinNotification(
  handler: (payload: WindowsToastEvent) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<WindowsToastEvent>('island:win-notification', (event) => {
    handler(event.payload);
  });
}

// --- Пульсация края в такт музыке (Этап 16) ---

export async function listenAudioLevel(
  handler: (payload: AudioLevelPayload) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<AudioLevelPayload>('island:audio-level', (event) => {
    handler(event.payload);
  });
}

// --- Телефон (локальный веб-сервер + QR-код, Этап 17) ---

export const EMPTY_PHONE_STATUS: PhoneStatusPayload = {
  running: false,
  url: null,
  qr_svg: null,
  lan_ip: '127.0.0.1',
  port: 0,
  receive_dir: '',
  items: [],
};

export async function getPhoneStatus(): Promise<PhoneStatusPayload> {
  if (!isTauriEnv()) return EMPTY_PHONE_STATUS;
  return invoke<PhoneStatusPayload>('get_phone_status');
}

export async function startPhoneServer(): Promise<PhoneStatusPayload> {
  if (!isTauriEnv()) return EMPTY_PHONE_STATUS;
  return invoke<PhoneStatusPayload>('start_phone_server');
}

export async function stopPhoneServer(): Promise<PhoneStatusPayload> {
  if (!isTauriEnv()) return EMPTY_PHONE_STATUS;
  return invoke<PhoneStatusPayload>('stop_phone_server');
}

export async function phoneShareText(text: string): Promise<PhoneTransferItem[]> {
  if (!isTauriEnv()) return [];
  return invoke<PhoneTransferItem[]>('phone_share_text', { text });
}

export async function phoneShareClipboard(): Promise<PhoneTransferItem[]> {
  if (!isTauriEnv()) return [];
  return invoke<PhoneTransferItem[]>('phone_share_clipboard');
}

export async function phonePickAndShareFiles(): Promise<PhoneTransferItem[]> {
  if (!isTauriEnv()) return [];
  return invoke<PhoneTransferItem[]>('phone_pick_and_share_files');
}

export async function phoneShareFromShelf(): Promise<PhoneTransferItem[]> {
  if (!isTauriEnv()) return [];
  return invoke<PhoneTransferItem[]>('phone_share_from_shelf');
}

export async function phoneRemoveItem(id: string): Promise<PhoneTransferItem[]> {
  if (!isTauriEnv()) return [];
  return invoke<PhoneTransferItem[]>('phone_remove_item', { id });
}

export async function phoneClearItems(): Promise<PhoneTransferItem[]> {
  if (!isTauriEnv()) return [];
  return invoke<PhoneTransferItem[]>('phone_clear_items');
}

export async function phoneCopyText(text: string): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('phone_copy_text', { text });
}

export async function phoneOpenReceiveDir(): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('phone_open_receive_dir');
}

export async function listenPhoneUpdated(
  handler: (items: PhoneTransferItem[]) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<PhoneTransferItem[]>('island:phone-updated', (event) => {
    handler(event.payload);
  });
}

export async function listenPhoneReceived(
  handler: (payload: PhoneReceivedEvent) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<PhoneReceivedEvent>('island:phone-received', (event) => {
    handler(event.payload);
  });
}

// --- ИИ-агенты Antigravity и OpenCode (Этап 18) ---

export const EMPTY_AGENTS_SNAPSHOT: AgentsSnapshotPayload = {
  port: 17825,
  active_agents: [],
  pending_decisions: [],
  history: [],
  opencode_plugin_installed: false,
  opencode_plugin_path: '',
  antigravity_hook_cmd: '',
};

export async function getAgentsState(): Promise<AgentsSnapshotPayload> {
  if (!isTauriEnv()) return EMPTY_AGENTS_SNAPSHOT;
  return invoke<AgentsSnapshotPayload>('get_agents_state');
}

export async function resolveAgentDecision(
  id: string,
  decision: 'allow' | 'deny' | 'select' | 'cancel',
  selected?: string,
): Promise<AgentsSnapshotPayload> {
  if (!isTauriEnv()) return EMPTY_AGENTS_SNAPSHOT;
  return invoke<AgentsSnapshotPayload>('resolve_agent_decision', {
    id,
    decision,
    selected: selected ?? null,
  });
}

export async function installOpencodePlugin(): Promise<AgentsSnapshotPayload> {
  if (!isTauriEnv()) return EMPTY_AGENTS_SNAPSHOT;
  return invoke<AgentsSnapshotPayload>('install_opencode_plugin');
}

export async function uninstallOpencodePlugin(): Promise<AgentsSnapshotPayload> {
  if (!isTauriEnv()) return EMPTY_AGENTS_SNAPSHOT;
  return invoke<AgentsSnapshotPayload>('uninstall_opencode_plugin');
}

export async function clearAgentsHistory(): Promise<AgentsSnapshotPayload> {
  if (!isTauriEnv()) return EMPTY_AGENTS_SNAPSHOT;
  return invoke<AgentsSnapshotPayload>('clear_agents_history');
}

export async function listenAgentsUpdated(
  handler: (payload: AgentsSnapshotPayload) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<AgentsSnapshotPayload>('island:agents-updated', (event) => {
    handler(event.payload);
  });
}

export async function listenAgentDecision(
  handler: (payload: AgentDecisionItem) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<AgentDecisionItem>('island:agent-decision', (event) => {
    handler(event.payload);
  });
}

export async function listenAgentToast(
  handler: (payload: AgentToastEvent) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<AgentToastEvent>('island:agent-toast', (event) => {
    handler(event.payload);
  });
}

// --- Голос в текст и глобальное исправление раскладки (Этап 19) ---

export async function startVoiceTyping(restorePrevWindow: boolean): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('start_voice_typing', { restorePrevWindow });
}

export async function fixSelectionLayout(restorePrevWindow: boolean): Promise<LayoutFixedEvent | null> {
  if (!isTauriEnv()) return null;
  return invoke<LayoutFixedEvent>('fix_selection_layout', { restorePrevWindow });
}

export async function listenLayoutFixed(
  handler: (payload: LayoutFixedEvent) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<LayoutFixedEvent>('island:layout-fixed', (event) => {
    handler(event.payload);
  });
}

// --- Мультимонитор, DPI и слежение глаз жильца за курсором (Этап 21) ---

export async function listMonitors(): Promise<MonitorEntry[]> {
  if (!isTauriEnv()) return [];
  try {
    return await invoke<MonitorEntry[]>('list_monitors');
  } catch {
    return [];
  }
}

export async function listenCursorGaze(
  handler: (payload: CursorGazePayload) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<CursorGazePayload>('island:cursor-gaze', (event) => {
    handler(event.payload);
  });
}

export async function listenDisplayChanged(
  handler: () => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen('island:display-changed', () => {
    handler();
  });
}

// --- Системные виджеты (Этап 3: процессы, таймер питания, очистка, аудиовыходы, GPU, порты) ---

export async function widgetsGetTopProcesses(sortBy: 'cpu' | 'ram' = 'cpu'): Promise<ProcessInfo[]> {
  if (!isTauriEnv()) return [];
  return invoke<ProcessInfo[]>('widgets_get_top_processes', { sortBy });
}

export async function widgetsKillProcess(pid: number): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('widgets_kill_process', { pid });
}

export async function widgetsGetPowerTimer(): Promise<PowerTimerStatus> {
  if (!isTauriEnv()) {
    return { active: false, mode: 'sleep', target_unix_ms: 0, total_sec: 0 };
  }
  return invoke<PowerTimerStatus>('widgets_get_power_timer');
}

export async function widgetsStartPowerTimer(
  mode: 'sleep' | 'shutdown' | 'reboot',
  minutes: number,
): Promise<PowerTimerStatus> {
  if (!isTauriEnv()) {
    return { active: false, mode, target_unix_ms: 0, total_sec: 0 };
  }
  return invoke<PowerTimerStatus>('widgets_start_power_timer', { mode, minutes });
}

export async function widgetsCancelPowerTimer(): Promise<PowerTimerStatus> {
  if (!isTauriEnv()) {
    return { active: false, mode: 'sleep', target_unix_ms: 0, total_sec: 0 };
  }
  return invoke<PowerTimerStatus>('widgets_cancel_power_timer');
}

export async function listenPowerTimerUpdated(
  handler: (payload: PowerTimerStatus) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<PowerTimerStatus>('island:power-timer-updated', (event) => {
    handler(event.payload);
  });
}

export async function widgetsGetCleanupStats(): Promise<CleanupStats> {
  if (!isTauriEnv()) return { recycle_bytes: 0, recycle_items: 0, temp_bytes: 0 };
  return invoke<CleanupStats>('widgets_get_cleanup_stats');
}

export async function widgetsEmptyRecycleBin(): Promise<CleanupStats> {
  if (!isTauriEnv()) return { recycle_bytes: 0, recycle_items: 0, temp_bytes: 0 };
  return invoke<CleanupStats>('widgets_empty_recycle_bin');
}

export async function widgetsCleanTempFiles(): Promise<[CleanTempResult, CleanupStats]> {
  if (!isTauriEnv()) {
    return [
      { freed_bytes: 0, skipped_count: 0 },
      { recycle_bytes: 0, recycle_items: 0, temp_bytes: 0 },
    ];
  }
  return invoke<[CleanTempResult, CleanupStats]>('widgets_clean_temp_files');
}

export async function widgetsListAudioOutputs(): Promise<AudioOutputInfo[]> {
  if (!isTauriEnv()) return [];
  return invoke<AudioOutputInfo[]>('widgets_list_audio_outputs');
}

export async function widgetsSetAudioOutput(deviceId: string): Promise<AudioOutputInfo[]> {
  if (!isTauriEnv()) return [];
  return invoke<AudioOutputInfo[]>('widgets_set_audio_output', { deviceId });
}

export async function widgetsGetGpuStatus(): Promise<GpuStatusInfo> {
  if (!isTauriEnv()) {
    return {
      available: false,
      name: '',
      load_percent: null,
      temp_c: null,
      vram_used_mb: null,
      vram_total_mb: null,
    };
  }
  return invoke<GpuStatusInfo>('widgets_get_gpu_status');
}

export async function widgetsGetLocalPorts(): Promise<LocalPortInfo[]> {
  if (!isTauriEnv()) return [];
  return invoke<LocalPortInfo[]>('widgets_get_local_ports');
}

export async function widgetsGetCryptoRates(forceRefresh = false): Promise<CryptoRatesPayload> {
  if (!isTauriEnv()) {
    return { updated_at_sec: 0, prices_usd: {}, stale: true };
  }
  return invoke<CryptoRatesPayload>('widgets_get_crypto_rates', { forceRefresh });
}

export async function widgetsRunMacro(
  command: string,
  shell: 'powershell' | 'cmd' = 'powershell',
): Promise<MacroRunResult> {
  if (!isTauriEnv()) {
    return { ok: false, output: tr('Недоступно вне приложения', 'Unavailable outside the app') };
  }
  return invoke<MacroRunResult>('widgets_run_macro', { command, shell });
}

export async function widgetsGetSteamHub(): Promise<SteamHubPayload> {
  if (!isTauriEnv()) {
    return { installed: false, running_app_id: 0, games: [] };
  }
  return invoke<SteamHubPayload>('widgets_get_steam_hub');
}

// --- Автообновление из GitHub Releases ---

export async function getUpdateState(): Promise<UpdateInfoPayload> {
  if (!isTauriEnv()) {
    return {
      status: 'idle',
      current_version: '0.0.0',
      latest_version: null,
      release_url: 'https://github.com/dfhhgeey/winlet/releases',
      release_notes: null,
      asset_name: null,
      download_url: null,
      is_portable: false,
      message: null,
      checked_at_sec: 0,
    };
  }
  return invoke<UpdateInfoPayload>('get_update_state');
}

export async function checkForUpdates(): Promise<UpdateInfoPayload> {
  if (!isTauriEnv()) return getUpdateState();
  return invoke<UpdateInfoPayload>('check_for_updates');
}

export async function installAvailableUpdate(): Promise<string> {
  if (!isTauriEnv()) {
    throw new Error(tr('Недоступно вне приложения', 'Unavailable outside the app'));
  }
  return invoke<string>('install_available_update');
}

export async function listenUpdateAvailable(
  handler: (payload: UpdateInfoPayload) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<UpdateInfoPayload>('island:update-available', (event) => {
    handler(event.payload);
  });
}

export async function listenUpdateStatus(
  handler: (payload: UpdateInfoPayload) => void,
): Promise<UnlistenFn | null> {
  if (!isTauriEnv()) return null;
  return listen<UpdateInfoPayload>('island:update-status', (event) => {
    handler(event.payload);
  });
}
