// Состояния конечного автомата острова
export type IslandState = 'idle' | 'compact' | 'expanded' | 'notification';

// Идентификаторы встроенных и пользовательских вкладок раскрытой панели
export type BuiltinTabId =
  | 'home'
  | 'weather'
  | 'chat'
  | 'clipboard'
  | 'text'
  | 'shelf'
  | 'notes'
  | 'calendar'
  | 'control'
  | 'phone'
  | 'agents';

export type TabId = BuiltinTabId | (string & {});

// Кнопка интерактивного действия в уведомлении острова (например, для ИИ-агентов)
export interface NotificationButton {
  label: string;
  variant?: 'allow' | 'deny' | 'choice';
  onClick: () => void;
}

// Данные для всплывающего уведомления острова
export interface NotificationPayload {
  id?: string;
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  buttons?: NotificationButton[];
  sticky?: boolean;
  durationMs?: number;
}

// Целевая геометрия острова внутри прозрачного полотна
export interface IslandGeometry {
  width: number;
  height: number;
  radius: number;
}

// Настройки видимости виджетов в пилюле (Idle)
export interface PillWidgetsConfig {
  show_battery: boolean;
  show_bluetooth: boolean;
  show_cpu: boolean;
  show_ram: boolean;
  show_network: boolean;
  metrics_interval_ms: number;
  show_privacy: boolean;
  show_keyboard: boolean;
  show_downloads: boolean;
  show_win_notifications: boolean;
  show_copied_badge: boolean;
  show_apps_status: boolean;
  show_pill_lyrics: boolean;
  show_currency?: boolean;
  currency_pair?: string;
}

// Закреплённый ярлык приложения в нижнем доке «Главной»
export interface AppShortcut {
  id: string;
  name: string;
  path: string;
  icon: string | null;
}

// Настройки погоды (Open-Meteo)
export interface WeatherConfig {
  auto_location: boolean;
  manual_city: string;
  manual_lat: number | null;
  manual_lon: number | null;
  refresh_interval_min: number;
}

// Настройки буфера обмена (этап 6)
export interface ClipboardConfig {
  max_items: number;
  show_copy_notification: boolean;
  excluded_processes: string[];
}

// Запись истории буфера обмена
export interface ClipboardEntry {
  id: string;
  kind: 'text' | 'link' | 'image' | 'video';
  text: string | null;
  preview: string;
  image_path: string | null;
  file_path: string | null;
  duration_sec: number | null;
  thumbnail: string | null;
  width: number | null;
  height: number | null;
  pinned: boolean;
  created_at: number;
  hash: string;
}

// Уведомление о новом фрагменте в буфере обмена
export interface ClipboardCopiedEvent {
  kind: string;
  preview: string;
}

// Настройки скриншотов и глобальной горячей клавиши (этап 7)
export interface ScreenshotConfig {
  region_hotkey: string;
}

// Провайдер встроенного веб-чата ИИ (этап 9a)
export interface ChatProviderConfig {
  id: string;
  name: string;
  url: string;
}

export const GEMINI_API_PROVIDER_ID = 'gemini-api';
export const CALENDAR_PROVIDER_ID = 'google-calendar';

export interface StorageInfo {
  path: string;
  portable: boolean;
}

export interface UpdateInfoPayload {
  status: 'idle' | 'up_to_date' | 'available' | 'downloading' | 'error' | string;
  current_version: string;
  latest_version: string | null;
  release_url: string | null;
  release_notes: string | null;
  asset_name: string | null;
  download_url: string | null;
  is_portable: boolean;
  message: string | null;
  checked_at_sec: number;
}

export interface GeminiImageAttachment {
  mime_type: string;
  data_base64: string;
  name?: string | null;
}

export interface GeminiChatMessage {
  role: 'user' | 'model';
  text: string;
  images?: GeminiImageAttachment[];
}

export interface GeminiChunkPayload {
  request_id: string;
  delta: string;
  done: boolean;
  error: string | null;
}

export interface GeminiModelInfo {
  id: string;
  display_name: string;
}

export interface ChatConfig {
  providers: ChatProviderConfig[];
  active_provider_id: string;
  gemini_api_key?: string;
  gemini_model?: string;
}

export interface ChatRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ChatStatusPayload {
  provider_id: string;
  status: 'idle' | 'loading' | 'ready' | 'error';
  message: string | null;
  current_url: string | null;
}

export type ScreenshotTool = 'region' | 'ocr' | 'qr' | 'picker' | 'record';
export type RegionCompleteAction = 'copy' | 'save' | 'pin' | 'to_island';

// Состояние активной записи экрана (этап 10)
export interface RecordingStatePayload {
  recording: boolean;
  elapsed_sec: number;
  width: number;
  height: number;
  fps: number;
}

export interface OverlayMetadata {
  vx: number;
  vy: number;
  width: number;
  height: number;
}

export interface ScreenshotToastEvent {
  title: string;
  subtitle: string | null;
  open_path: string | null;
}

export interface OcrResultEvent {
  text: string;
}

export interface QrResultEvent {
  text: string;
  is_url: boolean;
}

export interface ColorPickedEvent {
  hex: string;
  rgb: string;
}

export interface GeneralSettingsUpdate {
  language?: 'ru' | 'en' | string;
  expand_mode?: 'hover' | 'click' | string;
  visibility_mode?: 'always' | 'hide_maximized' | 'desktop_only' | string;
  calendar_url?: string;
  theme?: string;
  accent_color?: string;
  expand_delay_ms?: number;
  collapse_delay_ms?: number;
  animation_speed?: number;
  pill_scale?: number;
  music_pulse?: boolean;
  seasonal_mode?: 'auto' | 'winter' | 'off' | string;
  pill_skin?: string;
  pill_skin_color?: string;
  preferred_monitor?: string;
  island_position?: IslandPositionConfig;
  toggle_island_hotkey?: string;
  command_hotkey?: string;
  layout_fix_hotkey?: string;
  voice_hotkey?: string;
  region_hotkey?: string;
  autostart?: boolean;
}

// Конфигурация приложения, получаемая из Rust
export interface AppConfig {
  language?: 'ru' | 'en' | string;
  expand_mode?: 'hover' | 'click' | string;
  visibility_mode?: 'always' | 'hide_maximized' | 'desktop_only' | string;
  calendar_url?: string;
  expand_delay_ms: number;
  collapse_delay_ms: number;
  animation_speed: number;
  theme: 'obsidian' | 'midnight' | 'graphite' | 'oled' | string;
  accent_color: string;
  pill_scale: number;
  music_pulse: boolean;
  seasonal_mode: 'auto' | 'winter' | 'off' | string;
  pill_skin: string;
  pill_skin_color: string;
  preferred_monitor: string;
  island_position?: IslandPositionConfig;
  tabs?: TabsConfig;
  toggle_island_hotkey: string;
  command_hotkey: string;
  layout_fix_hotkey: string;
  voice_hotkey: string;
  autostart: boolean;
  pill: PillWidgetsConfig;
  shortcuts: AppShortcut[];
  weather: WeatherConfig;
  clipboard: ClipboardConfig;
  screenshot: ScreenshotConfig;
  chat: ChatConfig;
}

// Событие состояния курсора от Rust-трекера
export interface PointerStateEvent {
  inside: boolean;
}

// Состояние батареи ноутбука
export interface BatteryInfo {
  present: boolean;
  percent: number;
  charging: boolean;
}

// Заряд подключённого Bluetooth-устройства
export interface BluetoothDeviceBattery {
  name: string;
  percent: number;
}

// Скорость сети в байтах в секунду
export interface NetworkSpeed {
  down_bps: number;
  up_bps: number;
}

// Снимок системных метрик от Rust-бэкенда
export interface SystemStatsPayload {
  battery: BatteryInfo | null;
  bluetooth: BluetoothDeviceBattery[];
  cpu_percent: number | null;
  ram_percent: number | null;
  ram_used_gb: number | null;
  ram_total_gb: number | null;
  network: NetworkSpeed | null;
}

// Состояние текущего медиаплеера (Windows GSMTC)
export interface MediaStatePayload {
  active: boolean;
  is_playing: boolean;
  title: string;
  artist: string;
  album: string;
  source_app: string;
  thumbnail: string | null;
  position_ms: number;
  duration_ms: number;
  can_seek: boolean;
  can_next: boolean;
  can_prev: boolean;
  timeline_updated_at_ms: number;
  track_key: string;
}

// Системная громкость (Core Audio)
export interface VolumePayload {
  level: number;
  muted: boolean;
}

// Строка синхронизированного LRC-текста
export interface LyricLine {
  time_ms: number;
  text: string;
}

// Текст песни с LRCLIB
export interface LyricsPayload {
  track_key: string;
  synced: boolean;
  lines: LyricLine[];
  plain: string | null;
}

// Элемент почасового прогноза погоды
export interface HourlyForecastItem {
  time_iso: string;
  hour_label: string;
  temp_c: number;
  weather_code: number;
  is_day: boolean;
  precip_prob: number;
  precip_mm: number;
}

// Элемент прогноза на неделю
export interface DailyForecastItem {
  date_iso: string;
  day_label: string;
  weather_code: number;
  temp_min: number;
  temp_max: number;
  precip_prob: number;
  precip_mm: number;
}

// Полная сводка погоды от Open-Meteo
export interface WeatherPayload {
  city: string;
  latitude: number;
  longitude: number;
  temp_c: number;
  feels_like_c: number;
  weather_code: number;
  condition: string;
  theme: string;
  is_day: boolean;
  wind_speed_ms: number;
  wind_dir_deg: number;
  wind_dir_label: string;
  humidity: number;
  pressure_mmhg: number;
  pressure_hpa: number;
  sunrise: string;
  sunset: string;
  precip_mm: number;
  daily_precip_mm: number;
  precip_prob: number;
  uv_index: number;
  uv_label: string;
  today_min: number;
  today_max: number;
  rain_alert: string | null;
  hourly: HourlyForecastItem[];
  daily: DailyForecastItem[];
  updated_at_ms: number;
  stale: boolean;
}

// Результат поиска города Open-Meteo Geocoding
export interface CitySearchResult {
  name: string;
  admin1: string;
  country: string;
  latitude: number;
  longitude: number;
}

// Результат перевода текста из Rust-модуля text_tools (Этап 8)
export interface TranslateResponse {
  translated_text: string;
  detected_source: string;
  target_lang: string;
  provider: string;
  from_cache: boolean;
}

// Командная строка по Alt+Space (Этап 12)
export interface CommandSearchItem {
  kind: 'app' | 'file';
  name: string;
  path: string;
  subtitle: string;
}

export interface CurrencyRatesPayload {
  base: string;
  updated_at_sec: number;
  rates: Record<string, number>;
  stale: boolean;
}

export interface TimerEntry {
  id: string;
  label: string;
  is_reminder: boolean;
  total_sec: number;
  remaining_sec: number;
  ends_at_ms: number;
}

export interface TimerFiredPayload {
  label: string;
  is_reminder: boolean;
}

// Полка файлов и вкладка «Заметки» (Этап 13)
export interface ShelfItem {
  id: string;
  name: string;
  path: string;
  size_bytes: number;
  is_dir: boolean;
  ext: string;
  icon: string | null;
  thumbnail: string | null;
  added_at: number;
}

export interface FileDragHoverPayload {
  hovering: boolean;
  target: 'shortcuts' | 'shelf';
}

export interface NoteFolder {
  id: string;
  name: string;
}

export interface NoteItem {
  id: string;
  folder_id: string;
  title: string;
  content_html: string;
  plain_preview: string;
  pinned: boolean;
  updated_at: number;
}

export interface NotesData {
  folders: NoteFolder[];
  notes: NoteItem[];
}

// Вкладка «Управление» (Этап 14)
export interface RadioToggleInfo {
  available: boolean;
  enabled: boolean;
  status_text: string;
  can_toggle: boolean;
}

export interface MonitorBrightnessInfo {
  id: string;
  name: string;
  brightness: number;
  is_primary: boolean;
  is_wmi: boolean;
}

export interface AudioSessionInfo {
  key: string;
  pid: number;
  name: string;
  icon: string | null;
  volume: number;
  muted: boolean;
  is_active: boolean;
  is_system: boolean;
}

export interface PcLoadSnapshot {
  cpu_percent: number;
  ram_percent: number;
  ram_used_gb: number;
  ram_total_gb: number;
  net_down_bps: number;
  net_up_bps: number;
  battery: BatteryInfo | null;
  uptime_sec: number;
}

export interface ControlSnapshot {
  wifi: RadioToggleInfo;
  bluetooth: RadioToggleInfo;
  monitors: MonitorBrightnessInfo[];
  master_volume: VolumePayload;
  sessions: AudioSessionInfo[];
  load: PcLoadSnapshot;
}

export interface ControlLiveUpdate {
  master_volume: VolumePayload;
  sessions: AudioSessionInfo[];
  load: PcLoadSnapshot;
}

// Индикаторы в пилюле (Этап 15)
export interface PrivacyIndicator {
  mic_active: boolean;
  mic_apps: string[];
  cam_active: boolean;
  cam_apps: string[];
}

export interface KeyboardIndicator {
  layout: string;
  caps_lock: boolean;
}

export interface DownloadIndicator {
  name: string;
  source: string;
  percent: number | null;
  downloaded_bytes: number;
  total_bytes: number | null;
  speed_bps: number;
}

export interface SteamStatus {
  running: boolean;
  game_name: string | null;
  download: DownloadIndicator | null;
}

export interface ObsStatus {
  running: boolean;
  state: 'streaming' | 'recording' | 'replay' | 'idle' | string;
}

export interface PillIndicatorsPayload {
  privacy: PrivacyIndicator;
  keyboard: KeyboardIndicator;
  download: DownloadIndicator | null;
  steam: SteamStatus;
  obs: ObsStatus;
}

export interface WindowsToastEvent {
  title: string;
  body: string;
}

// Пиковый уровень и бит аудио для пульсации края острова (Этап 16)
export interface AudioLevelPayload {
  level: number;
  beat: number;
}

// Обмен с телефоном по локальной сети (Этап 17)
export interface PhoneTransferItem {
  id: string;
  direction: 'from_pc' | 'from_phone';
  kind: 'file' | 'photo' | 'text' | 'link';
  name: string;
  text: string | null;
  file_path: string | null;
  size_bytes: number;
  created_at: number;
}

export interface PhoneReceivedEvent {
  kind: 'file' | 'photo' | 'text' | 'link' | string;
  name: string;
  text: string | null;
  file_path: string | null;
}

export interface PhoneStatusPayload {
  running: boolean;
  url: string | null;
  qr_svg: string | null;
  lan_ip: string;
  port: number;
  receive_dir: string;
  items: PhoneTransferItem[];
}

// ИИ-агенты Antigravity и OpenCode (Этап 18)
export interface AgentStatusItem {
  agent: 'antigravity' | 'opencode' | string;
  label: string;
  state: 'thinking' | 'working' | 'waiting' | 'done' | 'error' | 'idle' | string;
  detail: string;
  cwd: string | null;
  updated_at: number;
}

export interface AgentDecisionItem {
  id: string;
  agent: 'antigravity' | 'opencode' | string;
  label: string;
  title: string;
  detail: string;
  kind: 'approve' | 'choice' | string;
  options: string[];
  created_at: number;
}

export interface AgentHistoryItem {
  id: string;
  agent: string;
  label: string;
  summary: string;
  outcome: string;
  created_at: number;
}

export interface AgentsSnapshotPayload {
  port: number;
  active_agents: AgentStatusItem[];
  pending_decisions: AgentDecisionItem[];
  history: AgentHistoryItem[];
  opencode_plugin_installed: boolean;
  opencode_plugin_path: string;
  antigravity_hook_cmd: string;
}

// Событие глобального исправления раскладки (Этап 19)
export interface LayoutFixedEvent {
  original: string;
  converted: string;
}

export interface AgentToastEvent {
  agent: string;
  label: string;
  state: string;
  detail: string;
}

// Информация о подключённом мониторе (Этап 21)
export interface MonitorEntry {
  id: string;
  name: string;
  width: number;
  height: number;
  x: number;
  y: number;
  scale_factor: number;
  is_primary: boolean;
}

// Нормализованное направление взгляда жильца на курсор (Этап 21)
export interface CursorGazePayload {
  x: number;
  y: number;
}

// Положение островка на экране (привязка, точные отступы и плавающий режим)
export interface IslandPositionConfig {
  anchor: 'left' | 'center' | 'right' | string;
  offset_x: number;
  offset_y: number;
  floating?: boolean;
  float_x?: number | null;
  float_y?: number | null;
  expand_up?: boolean;
}

export type TabWidgetKind =
  | 'player_full'
  | 'player_mini'
  | 'action_tiles'
  | 'shortcuts_dock'
  | 'weather_mini'
  | 'volume_mixer'
  | 'pc_monitor'
  | 'pinned_note'
  | 'quick_timers'
  | 'todo_list'
  | 'habit_tracker'
  | 'date_countdown'
  | 'eye_break'
  | 'tally_counter'
  | 'random_picker'
  | 'top_processes'
  | 'power_timer'
  | 'cleanup_tool'
  | 'audio_outputs'
  | 'gpu_status'
  | 'local_ports'
  | 'currency_rates'
  | 'pass_uuid_gen'
  | 'shell_macros'
  | 'ambient_noise'
  | 'web_bookmarks'
  | 'steam_hub'
  | string;

export interface TabWidgetInstance {
  id: string;
  kind: TabWidgetKind;
  span: 'half' | 'full' | string;
  rows?: number;
  title?: string;
  settings?: Record<string, unknown>;
}

export interface CustomTabConfig {
  id: string;
  label: string;
  icon: string;
  widgets: TabWidgetInstance[];
}

export interface TabsConfig {
  order: string[];
  hidden_tabs: string[];
  home_widgets: TabWidgetInstance[];
  custom_tabs: CustomTabConfig[];
}

// Информация о логическом/съёмном диске Windows (для виджета «Монитор ПК»)
export interface DiskInfo {
  letter: string;
  path: string;
  label: string;
  total_gb: number;
  free_gb: number;
  used_percent: number;
}

export interface ProcessInfo {
  pid: number;
  name: string;
  cpu_percent: number;
  ram_mb: number;
}

export interface PowerTimerStatus {
  active: boolean;
  mode: string;
  target_unix_ms: number;
  total_sec: number;
}

export interface CleanupStats {
  recycle_bytes: number;
  recycle_items: number;
  temp_bytes: number;
}

export interface CleanTempResult {
  freed_bytes: number;
  skipped_count: number;
}

export interface AudioOutputInfo {
  id: string;
  name: string;
  is_default: boolean;
}

export interface GpuStatusInfo {
  available: boolean;
  name: string;
  load_percent: number | null;
  temp_c: number | null;
  vram_used_mb: number | null;
  vram_total_mb: number | null;
}

export interface LocalPortInfo {
  port: number;
  pid: number;
  process_name: string;
  proto: string;
}

export interface CryptoRatesPayload {
  updated_at_sec: number;
  prices_usd: Record<string, number>;
  stale: boolean;
}

export interface MacroRunResult {
  ok: boolean;
  output: string;
}

export interface SteamGameEntry {
  app_id: number;
  name: string;
  last_updated: number;
  size_gb: number;
}

export interface SteamHubPayload {
  installed: boolean;
  running_app_id: number;
  games: SteamGameEntry[];
}
