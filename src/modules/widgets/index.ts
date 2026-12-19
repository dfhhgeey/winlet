import { tr } from '../../core/i18n';
import type {
  AppShortcut,
  AudioSessionInfo,
  ControlSnapshot,
  DiskInfo,
  LyricsPayload,
  MediaStatePayload,
  NotesData,
  PcLoadSnapshot,
  PillWidgetsConfig,
  RecordingStatePayload,
  SystemStatsPayload,
  TabWidgetInstance,
  TabWidgetKind,
  TimerEntry,
  VolumePayload,
  WeatherPayload,
} from '../../core/types';
import { icons } from '../../ui/icons';
import { formatSpeed } from '../control';
import { renderActionTiles, renderShortcutsDock, type ActionTileId } from '../launcher';
import {
  computeCurrentPositionMs,
  renderEqualizerHtml,
  renderHomePlayer,
} from '../media';
import type { CoverPalette } from '../media/color';
import { formatRecDuration } from '../stats';
import { getWeatherIcon } from '../weather';
import { getWidgetCols, getWidgetRows } from './grid';
import {
  renderDateCountdownWidget,
  renderEyeBreakWidget,
  renderHabitTrackerWidget,
  renderRandomPickerWidget,
  renderTallyCounterWidget,
  renderTodoWidget,
  type EyeBreakRuntimeState,
  type RandomPickerRuntimeState,
} from './productivity';
import {
  renderAudioOutputsWidget,
  renderCleanupToolWidget,
  renderGpuStatusWidget,
  renderLocalPortsWidget,
  renderPowerTimerWidget,
  renderTopProcessesWidget,
  type SystemWidgetsRuntime,
} from './system';
import {
  renderAmbientNoiseWidget,
  renderCurrencyRatesWidget,
  renderPassUuidWidget,
  renderShellMacrosWidget,
  renderSteamHubWidget,
  renderWebBookmarksWidget,
  type ExtraWidgetsRuntime,
} from './extra';

export * from './productivity';
export * from './system';
export * from './extra';
export * from './ambient';

export interface WidgetCatalogEntry {
  kind: TabWidgetKind;
  label: string;
  desc: string;
  category: 'media' | 'system' | 'tools';
  defaultSpan: 'half' | 'full';
}

export function getWidgetCatalog(): WidgetCatalogEntry[] {
  return [
    {
      kind: 'player_full',
      label: tr('Большой плеер', 'Full Media Player'),
      desc: tr('Обложка, прогресс, текст песни и ползунок громкости.', 'Cover art, progress, synced lyrics, and volume slider.'),
      category: 'media',
      defaultSpan: 'half',
    },
    {
      kind: 'player_mini',
      label: tr('Мини-плеер', 'Mini Player'),
      desc: tr('Компактная полоса управления текущим треком.', 'Compact bar to control the current track.'),
      category: 'media',
      defaultSpan: 'full',
    },
    {
      kind: 'action_tiles',
      label: tr('Плитки действий', 'Action Tiles'),
      desc: tr('Скриншоты, QR, OCR, пипетка, запись, голос и терминал (можно выбрать нужные).', 'Screenshots, QR, OCR, color picker, recording, voice, and terminal.'),
      category: 'tools',
      defaultSpan: 'half',
    },
    {
      kind: 'shortcuts_dock',
      label: tr('Док ярлыков', 'Shortcuts Dock'),
      desc: tr('Общая полоса программ или своя тематическая подборка (.exe / .lnk).', 'Shared app dock or a custom folder of shortcuts (.exe / .lnk).'),
      category: 'tools',
      defaultSpan: 'full',
    },
    {
      kind: 'weather_mini',
      label: tr('Мини-погода', 'Mini Weather'),
      desc: tr('Температура, ощущается как, состояние и прогноз на ближайшие 4 часа.', 'Temperature, feels-like, condition, and next 4-hour forecast.'),
      category: 'tools',
      defaultSpan: 'half',
    },
    {
      kind: 'volume_mixer',
      label: tr('Быстрый микшер звука', 'Quick Volume Mixer'),
      desc: tr('Общая громкость и топ-3 активные программы с отдельным уровнем.', 'Master volume and top 3 active apps with individual sliders.'),
      category: 'system',
      defaultSpan: 'half',
    },
    {
      kind: 'pc_monitor',
      label: tr('Монитор ПК и диски', 'PC & Disks Monitor'),
      desc: tr('Нагрузка CPU, RAM, сеть, питание и свободное место на локальных дисках.', 'CPU, RAM, network, power, and free space on local drives.'),
      category: 'system',
      defaultSpan: 'half',
    },
    {
      kind: 'pinned_note',
      label: tr('Закреплённая заметка', 'Pinned Note'),
      desc: tr('Выбранная заметка прямо на вкладке с чекбоксами и быстрой допиской.', 'Selected note right on the tab with quick line append.'),
      category: 'tools',
      defaultSpan: 'half',
    },
    {
      kind: 'quick_timers',
      label: tr('Быстрые таймеры', 'Quick Timers'),
      desc: tr('Пресеты 1 / 5 / 10 / 25 минут и живой список активных таймеров.', '1 / 5 / 10 / 25 min presets and live list of active timers.'),
      category: 'tools',
      defaultSpan: 'half',
    },
    {
      kind: 'todo_list',
      label: tr('Список дел (To-Do)', 'To-Do Checklist'),
      desc: tr('Чеклист задач на вкладке: добавление по Enter, отметка и очистка.', 'Checklist widget: add with Enter, check off, and clear.'),
      category: 'tools',
      defaultSpan: 'half',
    },
    {
      kind: 'habit_tracker',
      label: tr('Трекер привычек', 'Habit Tracker'),
      desc: tr('Ежедневные отметки (вода, зарядка и др.) с подсчётом серии дней.', 'Daily habit check-ins with day streak counter.'),
      category: 'tools',
      defaultSpan: 'half',
    },
    {
      kind: 'date_countdown',
      label: tr('Обратный отсчёт до даты', 'Date Countdown'),
      desc: tr('Сколько дней и часов осталось до отпуска, релиза или важной даты.', 'Days and hours left until an event, launch, or holiday.'),
      category: 'tools',
      defaultSpan: 'half',
    },
    {
      kind: 'eye_break',
      label: tr('Перерыв для глаз 20-20-20', 'Eye Break 20-20-20'),
      desc: tr('Таймер работы 20 мин и 20-секундного отдыха для зрения с уведомлением.', '20 min work / 20s eye rest timer with chime & notification.'),
      category: 'tools',
      defaultSpan: 'half',
    },
    {
      kind: 'tally_counter',
      label: tr('Счётчики (+1 / −1)', 'Tally Counters (+1 / −1)'),
      desc: tr('Произвольные счётчики подходов, стаканов и задач со сбросом.', 'Custom +/- counters for reps, cups, or tasks with reset.'),
      category: 'tools',
      defaultSpan: 'half',
    },
    {
      kind: 'random_picker',
      label: tr('Рулетка / Случайный выбор', 'Random Picker / Dice'),
      desc: tr('Монетка (Орёл/Решка), кубик d6/d20 и случайный выбор из вашего списка.', 'Coin flip, d6/d20 dice, and random pick from your list.'),
      category: 'tools',
      defaultSpan: 'half',
    },
    {
      kind: 'top_processes',
      label: tr('Топ-5 процессов', 'Top 5 Processes'),
      desc: tr('Самые тяжёлые программы по CPU или RAM с быстрым завершением.', 'Heaviest apps by CPU or RAM with quick process termination.'),
      category: 'system',
      defaultSpan: 'half',
    },
    {
      kind: 'power_timer',
      label: tr('Таймер сна / выключения ПК', 'PC Sleep / Shutdown Timer'),
      desc: tr('Отложенный сон, выключение или перезагрузка через N минут.', 'Scheduled sleep, shutdown, or restart countdown.'),
      category: 'system',
      defaultSpan: 'half',
    },
    {
      kind: 'cleanup_tool',
      label: tr('Корзина и Temp', 'Recycle Bin & Temp'),
      desc: tr('Размер Корзины и временных файлов Windows с очисткой в один клик.', 'Recycle Bin & Windows Temp size with one-click cleanup.'),
      category: 'system',
      defaultSpan: 'half',
    },
    {
      kind: 'audio_outputs',
      label: tr('Переключатель аудиовыхода', 'Audio Output Switcher'),
      desc: tr('Быстрый выбор между наушниками, колонками и монитором.', 'Quickly switch between headphones, speakers, and display audio.'),
      category: 'media',
      defaultSpan: 'half',
    },
    {
      kind: 'gpu_status',
      label: tr('Статус GPU', 'GPU Status'),
      desc: tr('Модель видеокарты, загрузка %, температура и видеопамять VRAM.', 'GPU model, utilization %, temperature, and VRAM usage.'),
      category: 'system',
      defaultSpan: 'half',
    },
    {
      kind: 'local_ports',
      label: tr('Локальные порты', 'Local Ports'),
      desc: tr('Открытые локальные TCP-порты и dev-серверы (открытие и остановка).', 'Listening TCP ports and dev servers (open or stop).'),
      category: 'tools',
      defaultSpan: 'half',
    },
    {
      kind: 'currency_rates',
      label: tr('Курсы валют и крипты', 'Currencies & Crypto'),
      desc: tr('USD, EUR, CNY и котировки BTC, ETH, TON (можно включить в пилюле).', 'Fiat rates & BTC, ETH, TON prices (optional pill ticker).'),
      category: 'tools',
      defaultSpan: 'half',
    },
    {
      kind: 'pass_uuid_gen',
      label: tr('Генератор паролей и UUID', 'Password & UUID Gen'),
      desc: tr('Безопасная генерация паролей, UUID v4 и HEX-ключей в один клик.', 'Secure password, UUID v4, and HEX key generator in one click.'),
      category: 'tools',
      defaultSpan: 'half',
    },
    {
      kind: 'shell_macros',
      label: tr('Shell-макросы в 1 клик', '1-Click Shell Macros'),
      desc: tr('Запуск сохранённых PowerShell и CMD команд без лишних окон.', 'Run saved PowerShell and CMD commands without extra windows.'),
      category: 'tools',
      defaultSpan: 'half',
    },
    {
      kind: 'ambient_noise',
      label: tr('Эмбиент-шум', 'Ambient Sounds'),
      desc: tr('Дождь, белый шум, ветер и космос на Web Audio API (0% CPU в паузе).', 'Rain, white noise, wind, and space synth via Web Audio (0% idle CPU).'),
      category: 'media',
      defaultSpan: 'half',
    },
    {
      kind: 'web_bookmarks',
      label: tr('Быстрые закладки', 'Quick Bookmarks'),
      desc: tr('Закреплённые веб-ссылки для открытия в браузере в один клик.', 'Pinned web links to open in your browser in one click.'),
      category: 'tools',
      defaultSpan: 'half',
    },
    {
      kind: 'steam_hub',
      label: tr('Мини-хаб Steam', 'Steam Mini Hub'),
      desc: tr('Недавние установленные игры Steam и запуск в один клик.', 'Installed Steam games and quick launch in one click.'),
      category: 'media',
      defaultSpan: 'half',
    },
  ];
}

export const WIDGET_CATALOG: WidgetCatalogEntry[] = getWidgetCatalog();

export interface WidgetsRenderContext {
  tabId: string;
  widgets: TabWidgetInstance[];
  stats: SystemStatsPayload;
  media: MediaStatePayload;
  volume: VolumePayload;
  lyrics: LyricsPayload | null;
  palette: CoverPalette;
  shortcuts: AppShortcut[];
  fileDragHover: boolean;
  weather: WeatherPayload | null;
  recording: RecordingStatePayload;
  notesData: NotesData;
  timers: TimerEntry[];
  controlSnapshot: ControlSnapshot | null;
  disks: DiskInfo[];
  visibleTabIds: string[];
  countdownEditingIds?: Set<string>;
  eyeBreakStates?: Map<string, EyeBreakRuntimeState>;
  randomResults?: Map<string, RandomPickerRuntimeState>;
  systemWidgets?: SystemWidgetsRuntime;
  extraWidgets?: ExtraWidgetsRuntime;
  pillConfig?: PillWidgetsConfig;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getWidgetTitle(widget: TabWidgetInstance, fallback: string): string {
  const custom = (widget.title || '').trim();
  return custom || fallback;
}

function renderMiniPlayerWidget(
  media: MediaStatePayload,
  volume: VolumePayload,
  palette: CoverPalette,
): string {
  const volIcon =
    volume.muted || volume.level === 0
      ? icons.volumeMute(13)
      : volume.level < 45
        ? icons.volumeLow(13)
        : icons.volumeHigh(13);

  if (!media.active) {
    return `
      <div class="wg-card wg-mini-player is-empty">
        <div class="wg-mini-player-left">
          <span class="wg-mini-cover-fallback">${icons.music(15)}</span>
          <div class="wg-mini-meta">
            <div class="wg-mini-title">${tr('Сейчас ничего не играет', 'Nothing playing')}</div>
            <div class="wg-mini-sub">${tr('Запустите музыку или видео', 'Start music or video playback')}</div>
          </div>
        </div>
        <div class="wg-mini-vol">
          <button type="button" class="player-icon-btn player-icon-btn-sm" data-wg-media="mute" title="${tr('Звук', 'Sound')}">${volIcon}</button>
          <span class="wg-mini-vol-pct">${volume.muted ? 0 : volume.level}%</span>
        </div>
      </div>
    `;
  }

  const cover = media.thumbnail
    ? `<img class="wg-mini-cover" src="${media.thumbnail}" alt="" />`
    : `<span class="wg-mini-cover-fallback">${icons.music(15)}</span>`;
  const posMs = computeCurrentPositionMs(media);
  const durMs = media.duration_ms;
  const pct = durMs > 0 ? Math.min(100, Math.max(0, (posMs / durMs) * 100)) : 0;

  return `
    <div class="wg-card wg-mini-player" style="--media-glow-1:${palette.primary};--media-glow-2:${palette.secondary};">
      <div class="wg-mini-player-left">
        ${cover}
        <div class="wg-mini-meta">
          <div class="wg-mini-title" title="${escapeHtml(media.title)}">${escapeHtml(media.title || tr('Без названия', 'Untitled'))}</div>
          <div class="wg-mini-sub" title="${escapeHtml(media.artist)}" ${media.artist.trim() ? '' : 'hidden'}>${escapeHtml(media.artist)}</div>
        </div>
      </div>
      <div class="wg-mini-controls">
        ${renderEqualizerHtml(media.is_playing, palette.primary)}
        <button type="button" class="player-icon-btn player-icon-btn-sm" data-wg-media="prev" title="${tr('Предыдущий', 'Previous')}" ${media.can_prev ? '' : 'disabled'}>${icons.skipBack(13)}</button>
        <button type="button" class="player-play-btn wg-mini-play" data-wg-media="play" data-playing="${media.is_playing ? '1' : '0'}" title="${media.is_playing ? tr('Пауза', 'Pause') : tr('Играть', 'Play')}">${media.is_playing ? icons.pause(13) : icons.play(13)}</button>
        <button type="button" class="player-icon-btn player-icon-btn-sm" data-wg-media="next" title="${tr('Следующий', 'Next')}" ${media.can_next ? '' : 'disabled'}>${icons.skipForward(13)}</button>
        <button type="button" class="player-icon-btn player-icon-btn-sm" data-wg-media="mute" data-vol-bucket="${volume.muted || volume.level === 0 ? '0' : volume.level < 45 ? '1' : '2'}" title="${tr('Громкость', 'Volume')} ${volume.muted ? 0 : volume.level}%">${volIcon}</button>
      </div>
      <div class="wg-mini-progress-track">
        <div class="wg-mini-progress-fill" data-wg-progress-fill="1" style="width:${pct.toFixed(1)}%"></div>
      </div>
    </div>
  `;
}

function renderWeatherMiniWidget(
  widget: TabWidgetInstance,
  weather: WeatherPayload | null,
  canOpenWeatherTab: boolean,
): string {
  const heading = getWidgetTitle(widget, tr('Погода', 'Weather'));
  if (!weather) {
    return `
      <div class="wg-card wg-weather">
        <div class="wg-head">
          <span class="wg-head-title">${icons.weather(13)} ${escapeHtml(heading)}</span>
          <button type="button" class="wg-icon-btn" data-wg-weather-refresh="1" title="${tr('Обновить', 'Refresh')}">${icons.refresh(12)}</button>
        </div>
        <div class="wg-muted">${tr('Загрузка прогноза Open-Meteo...', 'Loading Open-Meteo forecast...')}</div>
      </div>
    `;
  }

  const nextHours = weather.hourly.slice(0, 4);
  const openBtn = canOpenWeatherTab
    ? `<button type="button" class="wg-link-btn" data-wg-goto-tab="weather" title="${tr('Открыть вкладку Погода', 'Open Weather tab')}">${tr('Подробнее', 'Details')}</button>`
    : '';

  return `
    <div class="wg-card wg-weather">
      <div class="wg-head">
        <span class="wg-head-title">${icons.mapPin(12)} ${escapeHtml(weather.city || heading)}</span>
        <div class="wg-head-actions">
          ${openBtn}
          <button type="button" class="wg-icon-btn" data-wg-weather-refresh="1" title="${tr('Обновить', 'Refresh')}">${icons.refresh(11)}</button>
        </div>
      </div>
      <div class="wg-weather-now">
        <div class="wg-weather-main">
          <span class="wg-weather-ico">${getWeatherIcon(weather.weather_code, weather.is_day, 24)}</span>
          <span class="wg-weather-temp">${Math.round(weather.temp_c)}°</span>
        </div>
        <div class="wg-weather-info">
          <div class="wg-weather-cond">${escapeHtml(weather.condition)}</div>
          <div class="wg-weather-feels">${tr('Ощущается', 'Feels like')} ${Math.round(weather.feels_like_c)}° · ${icons.wind(11)} ${Math.round(weather.wind_speed_ms)} ${tr('м/с', 'm/s')}</div>
        </div>
      </div>
      ${
        nextHours.length > 0
          ? `<div class="wg-weather-hours">
              ${nextHours
                .map(
                  (h) => `
                <div class="wg-wh-item">
                  <span class="wg-wh-t">${escapeHtml(h.hour_label)}</span>
                  <span class="wg-wh-i">${getWeatherIcon(h.weather_code, h.is_day, 13)}</span>
                  <span class="wg-wh-v">${Math.round(h.temp_c)}°</span>
                </div>
              `,
                )
                .join('')}
            </div>`
          : ''
      }
    </div>
  `;
}

function renderMixerSessionsHtml(sessions: AudioSessionInfo[]): string {
  const list = sessions.slice(0, 3);
  if (list.length === 0) {
    return `<div class="wg-muted">${tr('Нет активных аудиопрограмм', 'No active audio apps')}</div>`;
  }
  return list
    .map((s) => {
      const pct = s.muted ? 0 : s.volume;
      return `
        <div class="wg-mixer-row" data-wg-session-row="${escapeHtml(s.key)}">
          <button
            type="button"
            class="wg-mixer-mute ${s.muted ? 'is-muted' : ''}"
            data-ctrl-app-mute="${escapeHtml(s.key)}"
            title="${escapeHtml(s.name)}"
          >${s.icon ? `<img class="wg-app-ico" src="${s.icon}" alt="" />` : icons.appFallback(12)}</button>
          <span class="wg-mixer-name" title="${escapeHtml(s.name)}">${escapeHtml(s.name)}</span>
          <input
            type="range"
            class="ctrl-range wg-mixer-range"
            min="0"
            max="100"
            value="${s.volume}"
            style="--pct: ${pct}%"
            data-ctrl-app-vol="${escapeHtml(s.key)}"
          />
          <span class="wg-mixer-pct" data-ctrl-app-pct="${escapeHtml(s.key)}">${s.muted ? '0%' : `${s.volume}%`}</span>
        </div>
      `;
    })
    .join('');
}

function renderVolumeMixerWidget(
  widget: TabWidgetInstance,
  volume: VolumePayload,
  snapshot: ControlSnapshot | null,
): string {
  const heading = getWidgetTitle(widget, tr('Микшер звука', 'Volume Mixer'));
  const sessions = snapshot?.sessions || [];
  const masterVal = volume.muted ? 0 : volume.level;
  const volIcon =
    volume.muted || masterVal <= 0
      ? icons.volumeMute(13)
      : masterVal < 45
        ? icons.volumeLow(13)
        : icons.volumeHigh(13);

  return `
    <div class="wg-card wg-mixer">
      <div class="wg-head">
        <span class="wg-head-title">${volIcon} ${escapeHtml(heading)}</span>
        <span class="wg-head-val" data-wg-master-pct="1">${masterVal}%</span>
      </div>
      <div class="wg-mixer-row is-master ${volume.muted ? 'is-muted' : ''}" id="ctrl-master-row">
        <button type="button" class="wg-mixer-mute ${volume.muted ? 'is-muted' : ''}" id="btn-ctrl-master-mute" title="${tr('Общий звук', 'Master volume')}">${volIcon}</button>
        <span class="wg-mixer-name">${tr('Система', 'System')}</span>
        <input
          type="range"
          id="ctrl-master-slider"
          class="ctrl-range wg-mixer-range"
          min="0"
          max="100"
          value="${volume.level}"
          style="--pct: ${masterVal}%"
        />
        <span class="wg-mixer-pct" id="ctrl-master-pct">${masterVal}%</span>
      </div>
      <div class="wg-mixer-list" data-wg-mixer-list="1">${renderMixerSessionsHtml(sessions)}</div>
    </div>
  `;
}

function renderPcDisksHtml(disks: DiskInfo[]): string {
  if (disks.length === 0) {
    return `<div class="wg-muted">${tr('Чтение дисков...', 'Reading drives...')}</div>`;
  }
  const gbUnit = tr('ГБ', 'GB');
  return `
    <div class="wg-disks-list">
      ${disks
        .slice(0, 4)
        .map(
          (d) => `
        <button
          type="button"
          class="wg-disk-row"
          data-wg-open-path="${escapeHtml(d.path)}"
          title="${tr('Открыть', 'Open')} ${escapeHtml(d.path)} (${d.free_gb} ${gbUnit} ${tr('свободно из', 'free of')} ${d.total_gb} ${gbUnit})"
        >
          <span class="wg-disk-name">${escapeHtml(d.letter)}${d.label ? ` · ${escapeHtml(d.label)}` : ''}</span>
          <span class="wg-disk-bar"><span class="wg-disk-fill ${d.used_percent >= 90 ? 'is-high' : d.used_percent >= 75 ? 'is-mid' : ''}" style="width:${d.used_percent}%"></span></span>
          <span class="wg-disk-free">${d.free_gb} ${gbUnit}</span>
        </button>
      `,
        )
        .join('')}
    </div>
  `;
}

function renderPcMonitorWidget(
  widget: TabWidgetInstance,
  stats: SystemStatsPayload,
  snapshot: ControlSnapshot | null,
  disks: DiskInfo[],
): string {
  const heading = getWidgetTitle(widget, tr('Монитор ПК и диски', 'PC & Disks Monitor'));
  const cpu = snapshot?.load.cpu_percent ?? stats.cpu_percent ?? 0;
  const ram = snapshot?.load.ram_percent ?? stats.ram_percent ?? 0;
  const ramUsed = snapshot?.load.ram_used_gb ?? stats.ram_used_gb ?? 0;
  const ramTotal = snapshot?.load.ram_total_gb ?? stats.ram_total_gb ?? 0;
  const down = snapshot?.load.net_down_bps ?? stats.network?.down_bps ?? 0;
  const up = snapshot?.load.net_up_bps ?? stats.network?.up_bps ?? 0;
  const bat = snapshot?.load.battery ?? stats.battery;
  const gShort = tr('Г', 'G');

  return `
    <div class="wg-card wg-pc">
      <div class="wg-head">
        <span class="wg-head-title">${icons.activity(13)} ${escapeHtml(heading)}</span>
        <span class="wg-pc-net" data-wg-pc-net="1" title="${tr('Скорость сети', 'Network speed')}">↓ ${formatSpeed(down)} · ↑ ${formatSpeed(up)}</span>
      </div>
      <div class="wg-pc-metrics">
        <div class="wg-pc-stat">
          <div class="wg-pc-stat-row"><span>CPU</span><strong data-wg-pc-cpu-val="1">${cpu}%</strong></div>
          <div class="wg-bar"><span class="wg-bar-fill ${cpu >= 85 ? 'is-high' : cpu >= 60 ? 'is-mid' : ''}" data-wg-pc-cpu-bar="1" style="width:${cpu}%"></span></div>
        </div>
        <div class="wg-pc-stat">
          <div class="wg-pc-stat-row"><span data-wg-pc-ram-lbl="1">RAM · ${ramUsed}/${ramTotal}${gShort}</span><strong data-wg-pc-ram-val="1">${ram}%</strong></div>
          <div class="wg-bar"><span class="wg-bar-fill ${ram >= 85 ? 'is-high' : ram >= 65 ? 'is-mid' : ''}" data-wg-pc-ram-bar="1" style="width:${ram}%"></span></div>
        </div>
      </div>
      ${
        bat?.present
          ? `<div class="wg-pc-bat" data-wg-pc-bat="1">${bat.charging ? icons.batteryCharging(12) : icons.battery(12)} ${tr('Питание', 'Power')}: ${bat.percent}%${bat.charging ? tr(' (зарядка)', ' (charging)') : ''}</div>`
          : ''
      }
      <div data-wg-pc-disks="1">${renderPcDisksHtml(disks)}</div>
    </div>
  `;
}

function renderPinnedNoteWidget(
  widget: TabWidgetInstance,
  notesData: NotesData,
  canOpenNotesTab: boolean,
): string {
  const noteId = typeof widget.settings?.note_id === 'string' ? widget.settings.note_id : '';
  const note =
    notesData.notes.find((n) => n.id === noteId) ||
    notesData.notes.find((n) => n.pinned) ||
    notesData.notes[0] ||
    null;

  if (!note) {
    return `
      <div class="wg-card wg-note">
        <div class="wg-head">
          <span class="wg-head-title">${icons.notes(13)} ${escapeHtml(getWidgetTitle(widget, tr('Заметка', 'Note')))}</span>
          ${canOpenNotesTab ? `<button type="button" class="wg-link-btn" data-wg-goto-tab="notes">${tr('Открыть', 'Open')}</button>` : ''}
        </div>
        <div class="wg-muted">${tr('Нет сохранённых заметок.', 'No saved notes.')}</div>
      </div>
    `;
  }

  const title = getWidgetTitle(widget, note.title || tr('Без названия', 'Untitled'));
  const plainText = (note.plain_preview || '')
    .trim()
    .slice(0, 260) || tr('Пустая заметка', 'Empty note');

  return `
    <div class="wg-card wg-note" data-wg-note-id="${escapeHtml(note.id)}">
      <div class="wg-head">
        <span class="wg-head-title">${icons.notes(13)} ${escapeHtml(title)}</span>
        ${canOpenNotesTab ? `<button type="button" class="wg-link-btn" data-wg-open-note="${escapeHtml(note.id)}">${tr('Редактор', 'Edit')}</button>` : ''}
      </div>
      <div class="wg-note-body">${escapeHtml(plainText)}</div>
      <div class="wg-note-append">
        <input
          type="text"
          class="wg-input widget-focus-input"
          data-wg-note-append-input="${escapeHtml(note.id)}"
          placeholder="${tr('Дописать строку и Enter...', 'Append line & press Enter...')}"
        />
        <button type="button" class="wg-btn-sm" data-wg-note-append-btn="${escapeHtml(note.id)}" title="${tr('Добавить строку', 'Add line')}">+</button>
      </div>
    </div>
  `;
}

function renderQuickTimersListHtml(timers: TimerEntry[]): string {
  if (timers.length === 0) {
    return `<div class="wg-muted">${tr('Активных таймеров нет', 'No active timers')}</div>`;
  }
  return `
    <div class="wg-timers-list">
      ${timers
        .slice(0, 3)
        .map(
          (t) => `
        <div class="wg-timer-row">
          <span class="wg-timer-label">${escapeHtml(t.label)}</span>
          <span class="wg-timer-clock">${formatRecDuration(t.remaining_sec)}</span>
          <button type="button" class="wg-icon-btn" data-note-cancel-timer="${escapeHtml(t.id)}" title="${tr('Отменить', 'Cancel')}">${icons.close(11)}</button>
        </div>
      `,
        )
        .join('')}
    </div>
  `;
}

function renderQuickTimersWidget(widget: TabWidgetInstance, timers: TimerEntry[]): string {
  const heading = getWidgetTitle(widget, tr('Быстрые таймеры', 'Quick Timers'));
  const presets = [1, 5, 10, 25];

  return `
    <div class="wg-card wg-timers">
      <div class="wg-head">
        <span class="wg-head-title">${icons.timer(13)} ${escapeHtml(heading)}</span>
      </div>
      <div class="wg-timers-presets">
        ${presets
          .map(
            (m) => `
          <button type="button" class="wg-chip-btn" data-wg-timer-min="${m}">${m} ${tr('мин', 'min')}</button>
        `,
          )
          .join('')}
        <div class="wg-timer-custom">
          <input
            type="number"
            min="1"
            max="360"
            value="15"
            class="wg-num-input widget-focus-input"
            data-wg-timer-input="${escapeHtml(widget.id)}"
          />
          <button type="button" class="wg-btn-sm" data-wg-timer-custom="${escapeHtml(widget.id)}" title="${tr('Старт', 'Start')}">▶</button>
        </div>
      </div>
      <div data-wg-timers-slot="1">${renderQuickTimersListHtml(timers)}</div>
    </div>
  `;
}

function renderSingleWidget(widget: TabWidgetInstance, ctx: WidgetsRenderContext): string {
  switch (widget.kind) {
    case 'player_full':
      return `
        <div id="home-player-slot" class="home-player-slot">
          ${renderHomePlayer(ctx.media, ctx.volume, ctx.lyrics, ctx.palette)}
        </div>
      `;
    case 'player_mini':
      return renderMiniPlayerWidget(ctx.media, ctx.volume, ctx.palette);
    case 'action_tiles': {
      const rawTiles = Array.isArray(widget.settings?.tiles)
        ? (widget.settings.tiles as ActionTileId[])
        : undefined;
      return `
        <div id="home-tiles-slot" class="home-tiles-slot" data-wg-tiles-filter="${escapeHtml(JSON.stringify(rawTiles || []))}">
          ${renderActionTiles(ctx.recording, rawTiles)}
        </div>
      `;
    }
    case 'shortcuts_dock': {
      const mode = widget.settings?.mode === 'custom' ? 'custom' : 'global';
      if (mode === 'custom') {
        const customItems = Array.isArray(widget.settings?.items)
          ? (widget.settings.items as AppShortcut[])
          : [];
        return `
          <div class="wg-dock-wrap">
            ${widget.title?.trim() ? `<div class="wg-dock-title">${escapeHtml(widget.title)}</div>` : ''}
            ${renderShortcutsDock(customItems, false, widget.id)}
          </div>
        `;
      }
      return `
        <div id="home-shortcuts-slot" class="home-shortcuts-slot">
          ${renderShortcutsDock(ctx.shortcuts, ctx.fileDragHover)}
        </div>
      `;
    }
    case 'weather_mini':
      return renderWeatherMiniWidget(
        widget,
        ctx.weather,
        ctx.visibleTabIds.includes('weather'),
      );
    case 'volume_mixer':
      return renderVolumeMixerWidget(widget, ctx.volume, ctx.controlSnapshot);
    case 'pc_monitor':
      return renderPcMonitorWidget(widget, ctx.stats, ctx.controlSnapshot, ctx.disks);
    case 'pinned_note':
      return renderPinnedNoteWidget(
        widget,
        ctx.notesData,
        ctx.visibleTabIds.includes('notes'),
      );
    case 'quick_timers':
      return renderQuickTimersWidget(widget, ctx.timers);
    case 'todo_list':
      return renderTodoWidget(widget);
    case 'habit_tracker':
      return renderHabitTrackerWidget(widget);
    case 'date_countdown':
      return renderDateCountdownWidget(
        widget,
        Boolean(ctx.countdownEditingIds?.has(widget.id)),
      );
    case 'eye_break': {
      const workMin =
        typeof widget.settings?.work_min === 'number' && widget.settings.work_min > 0
          ? widget.settings.work_min
          : 20;
      const rt = ctx.eyeBreakStates?.get(widget.id) || {
        workMin,
        phase: 'work' as const,
        running: false,
        remainingSec: workMin * 60,
      };
      return renderEyeBreakWidget(widget, rt);
    }
    case 'tally_counter':
      return renderTallyCounterWidget(widget);
    case 'random_picker':
      return renderRandomPickerWidget(widget, ctx.randomResults?.get(widget.id));
    case 'top_processes':
      return ctx.systemWidgets
        ? renderTopProcessesWidget(widget, ctx.systemWidgets)
        : `<div class="wg-card"><div class="wg-muted">${tr('Загрузка процессов…', 'Loading processes…')}</div></div>`;
    case 'power_timer':
      return ctx.systemWidgets
        ? renderPowerTimerWidget(widget, ctx.systemWidgets)
        : `<div class="wg-card"><div class="wg-muted">${tr('Загрузка…', 'Loading…')}</div></div>`;
    case 'cleanup_tool':
      return ctx.systemWidgets
        ? renderCleanupToolWidget(widget, ctx.systemWidgets)
        : `<div class="wg-card"><div class="wg-muted">${tr('Загрузка…', 'Loading…')}</div></div>`;
    case 'audio_outputs':
      return ctx.systemWidgets
        ? renderAudioOutputsWidget(widget, ctx.systemWidgets)
        : `<div class="wg-card"><div class="wg-muted">${tr('Загрузка устройств…', 'Loading audio devices…')}</div></div>`;
    case 'gpu_status':
      return ctx.systemWidgets
        ? renderGpuStatusWidget(widget, ctx.systemWidgets)
        : `<div class="wg-card"><div class="wg-muted">${tr('Загрузка GPU…', 'Loading GPU stats…')}</div></div>`;
    case 'local_ports':
      return ctx.systemWidgets
        ? renderLocalPortsWidget(widget, ctx.systemWidgets)
        : `<div class="wg-card"><div class="wg-muted">${tr('Сканирование портов…', 'Scanning ports…')}</div></div>`;
    case 'currency_rates':
      return ctx.extraWidgets && ctx.pillConfig
        ? renderCurrencyRatesWidget(widget, ctx.extraWidgets, ctx.pillConfig)
        : `<div class="wg-card"><div class="wg-muted">${tr('Загрузка курсов…', 'Loading rates…')}</div></div>`;
    case 'pass_uuid_gen':
      return ctx.extraWidgets
        ? renderPassUuidWidget(widget, ctx.extraWidgets)
        : `<div class="wg-card"><div class="wg-muted">${tr('Генератор…', 'Generator…')}</div></div>`;
    case 'shell_macros':
      return ctx.extraWidgets
        ? renderShellMacrosWidget(widget, ctx.extraWidgets)
        : `<div class="wg-card"><div class="wg-muted">${tr('Загрузка…', 'Loading…')}</div></div>`;
    case 'ambient_noise':
      return ctx.extraWidgets
        ? renderAmbientNoiseWidget(widget, ctx.extraWidgets)
        : `<div class="wg-card"><div class="wg-muted">${tr('Эмбиент…', 'Ambient…')}</div></div>`;
    case 'web_bookmarks':
      return renderWebBookmarksWidget(widget);
    case 'steam_hub':
      return ctx.extraWidgets
        ? renderSteamHubWidget(widget, ctx.extraWidgets)
        : `<div class="wg-card"><div class="wg-muted">${tr('Сканирование Steam…', 'Scanning Steam…')}</div></div>`;
    default:
      return `<div class="wg-card"><div class="wg-muted">${tr('Неизвестный виджет', 'Unknown widget')}: ${escapeHtml(widget.kind)}</div></div>`;
  }
}

// Проверяет, содержит ли вкладка (Главная или пользовательская) хотя бы один виджет указанного типа
export function widgetsContainKind(widgets: TabWidgetInstance[], kinds: TabWidgetKind[]): boolean {
  const set = new Set<string>(kinds);
  return widgets.some((w) => set.has(w.kind));
}

// Рендерит содержимое настраиваемой вкладки («Главная» или созданной пользователем)
export function renderComposableTab(ctx: WidgetsRenderContext): string {
  if (ctx.widgets.length === 0) {
    return `
      <div class="tab-panel tab-composable is-empty" data-tab="${escapeHtml(ctx.tabId)}">
        <div class="wg-empty-tab">
          ${icons.sliders(20)}
          <div class="wg-empty-title">${tr('Вкладка пока пустая', 'This tab is empty')}</div>
          <div class="wg-empty-sub">${tr('Откройте Настройки → Конструктор Вкладок и добавьте нужные блоки.', 'Open Settings → Tab Builder to add widgets.')}</div>
          <button type="button" class="btn-accent" id="btn-wg-open-settings">${tr('Открыть Конструктор', 'Open Builder')}</button>
        </div>
      </div>
    `;
  }

  const cellsHtml = ctx.widgets
    .map((w) => {
      const cols = getWidgetCols(w);
      const rows = getWidgetRows(w);
      const spanClass = cols === 2 ? 'is-full' : 'is-half';
      return `
        <div
          class="wg-cell ${spanClass}"
          data-widget-id="${escapeHtml(w.id)}"
          data-widget-kind="${escapeHtml(w.kind)}"
          data-wg-cols="${cols}"
          data-wg-rows="${rows}"
          style="grid-column: span ${cols}; grid-row: span ${rows};"
        >
          <span class="wg-drag-handle" data-wg-drag-handle="1" title="${tr('Перетащить блок', 'Drag widget')}">${icons.grip(12)}</span>
          ${renderSingleWidget(w, ctx)}
          <span class="wg-resize-handle" data-wg-resize-handle="1" title="${tr('Потяните, чтобы растянуть или сузить', 'Drag to resize')} (${cols}×${rows})"></span>
        </div>
      `;
    })
    .join('');

  return `
    <div class="tab-panel tab-composable" data-tab="${escapeHtml(ctx.tabId)}">
      <div class="widgets-tab-grid">${cellsHtml}</div>
    </div>
  `;
}

// Точечное обновление живых виджетов (ПК, микшер, диски) без перезагрузки DOM вкладки
export function patchWidgetsLiveDom(
  root: HTMLElement,
  opts: {
    load?: PcLoadSnapshot;
    sessions?: AudioSessionInfo[];
    disks?: DiskInfo[];
    skipMixerUpdate?: boolean;
  },
): void {
  if (opts.load) {
    const { cpu_percent, ram_percent, ram_used_gb, ram_total_gb, net_down_bps, net_up_bps, battery } =
      opts.load;
    root.querySelectorAll<HTMLElement>('[data-wg-pc-net]').forEach((el) => {
      el.textContent = `↓ ${formatSpeed(net_down_bps)} · ↑ ${formatSpeed(net_up_bps)}`;
    });
    root.querySelectorAll<HTMLElement>('[data-wg-pc-cpu-val]').forEach((el) => {
      el.textContent = `${cpu_percent}%`;
    });
    root.querySelectorAll<HTMLElement>('[data-wg-pc-cpu-bar]').forEach((el) => {
      el.style.width = `${cpu_percent}%`;
      el.classList.toggle('is-high', cpu_percent >= 85);
      el.classList.toggle('is-mid', cpu_percent >= 60 && cpu_percent < 85);
    });
    root.querySelectorAll<HTMLElement>('[data-wg-pc-ram-lbl]').forEach((el) => {
      el.textContent = `RAM · ${ram_used_gb}/${ram_total_gb}${tr('Г', 'G')}`;
    });
    root.querySelectorAll<HTMLElement>('[data-wg-pc-ram-val]').forEach((el) => {
      el.textContent = `${ram_percent}%`;
    });
    root.querySelectorAll<HTMLElement>('[data-wg-pc-ram-bar]').forEach((el) => {
      el.style.width = `${ram_percent}%`;
      el.classList.toggle('is-high', ram_percent >= 85);
      el.classList.toggle('is-mid', ram_percent >= 65 && ram_percent < 85);
    });
    if (battery?.present) {
      root.querySelectorAll<HTMLElement>('[data-wg-pc-bat]').forEach((el) => {
        el.innerHTML = `${battery.charging ? icons.batteryCharging(12) : icons.battery(12)} ${tr('Питание', 'Power')}: ${battery.percent}%${battery.charging ? tr(' (зарядка)', ' (charging)') : ''}`;
      });
    }
  }

  if (opts.disks) {
    const disksHtml = renderPcDisksHtml(opts.disks);
    root.querySelectorAll<HTMLElement>('[data-wg-pc-disks]').forEach((el) => {
      if (el.dataset.lastDisksHtml !== disksHtml) {
        el.dataset.lastDisksHtml = disksHtml;
        el.innerHTML = disksHtml;
      }
    });
  }

  if (opts.sessions && !opts.skipMixerUpdate) {
    const sliced = opts.sessions.slice(0, 3);
    root.querySelectorAll<HTMLElement>('[data-wg-mixer-list]').forEach((listEl) => {
      const existingRows = Array.from(
        listEl.querySelectorAll<HTMLElement>('[data-wg-session-row]'),
      );
      const sameKeys =
        existingRows.length === sliced.length &&
        sliced.every((s, idx) => existingRows[idx]?.dataset.wgSessionRow === s.key);
      if (sameKeys && sliced.length > 0) {
        for (const s of sliced) {
          const row = existingRows.find((r) => r.dataset.wgSessionRow === s.key);
          if (!row) continue;
          const slider = row.querySelector<HTMLInputElement>('[data-ctrl-app-vol]');
          const pctEl = row.querySelector<HTMLElement>('[data-ctrl-app-pct]');
          const muteBtn = row.querySelector<HTMLButtonElement>('[data-ctrl-app-mute]');
          const effectivePct = s.muted ? 0 : s.volume;
          if (slider && document.activeElement !== slider) {
            slider.value = String(s.volume);
            slider.style.setProperty('--pct', `${effectivePct}%`);
          }
          if (pctEl) {
            pctEl.textContent = s.muted ? '0%' : `${s.volume}%`;
          }
          if (muteBtn) {
            muteBtn.classList.toggle('is-muted', s.muted);
          }
        }
      } else {
        listEl.innerHTML = renderMixerSessionsHtml(sliced);
      }
    });
  }
}

export function patchQuickTimersWidgets(root: HTMLElement, timers: TimerEntry[]): void {
  const html = renderQuickTimersListHtml(timers);
  root.querySelectorAll<HTMLElement>('[data-wg-timers-slot]').forEach((slot) => {
    slot.innerHTML = html;
  });
}

// Точечно обновляет мини-плеер без пересоздания DOM, чтобы эквалайзер и полоса прогресса не сбрасывались
export function patchMiniPlayerWidgets(
  root: HTMLElement,
  media: MediaStatePayload,
  volume: VolumePayload,
  palette: CoverPalette,
): void {
  const volBucket = volume.muted || volume.level === 0 ? '0' : volume.level < 45 ? '1' : '2';
  const volIcon =
    volBucket === '0'
      ? icons.volumeMute(13)
      : volBucket === '1'
        ? icons.volumeLow(13)
        : icons.volumeHigh(13);
  const volPct = volume.muted ? 0 : volume.level;

  root.querySelectorAll<HTMLElement>('[data-widget-kind="player_mini"]').forEach((cell) => {
    const card = cell.querySelector<HTMLElement>('.wg-mini-player');
    if (!card) return;

    const wasEmpty = card.classList.contains('is-empty');
    if (!media.active) {
      if (!wasEmpty) {
        card.outerHTML = renderMiniPlayerWidget(media, volume, palette);
        return;
      }
      const pctEl = card.querySelector<HTMLElement>('.wg-mini-vol-pct');
      if (pctEl) pctEl.textContent = `${volPct}%`;
      const muteBtn = card.querySelector<HTMLButtonElement>('[data-wg-media="mute"]');
      if (muteBtn && muteBtn.dataset.volBucket !== volBucket) {
        muteBtn.dataset.volBucket = volBucket;
        muteBtn.innerHTML = volIcon;
      }
      return;
    }

    if (wasEmpty) {
      card.outerHTML = renderMiniPlayerWidget(media, volume, palette);
      return;
    }

    card.style.setProperty('--media-glow-1', palette.primary);
    card.style.setProperty('--media-glow-2', palette.secondary);

    const left = card.querySelector<HTMLElement>('.wg-mini-player-left');
    if (left) {
      const existingImg = left.querySelector<HTMLImageElement>('img.wg-mini-cover');
      const existingFallback = left.querySelector<HTMLElement>('.wg-mini-cover-fallback');
      if (media.thumbnail) {
        if (existingImg) {
          if (existingImg.getAttribute('src') !== media.thumbnail) {
            existingImg.setAttribute('src', media.thumbnail);
          }
        } else {
          const img = document.createElement('img');
          img.className = 'wg-mini-cover';
          img.alt = '';
          img.src = media.thumbnail;
          if (existingFallback) existingFallback.replaceWith(img);
          else left.prepend(img);
        }
      } else if (!existingFallback) {
        const fb = document.createElement('span');
        fb.className = 'wg-mini-cover-fallback';
        fb.innerHTML = icons.music(15);
        if (existingImg) existingImg.replaceWith(fb);
        else left.prepend(fb);
      }
    }

    const titleEl = card.querySelector<HTMLElement>('.wg-mini-title');
    if (titleEl) {
      const nextTitle = media.title || tr('Без названия', 'Untitled');
      if (titleEl.textContent !== nextTitle) titleEl.textContent = nextTitle;
      if (titleEl.title !== media.title) titleEl.title = media.title;
    }

    const subEl = card.querySelector<HTMLElement>('.wg-mini-sub');
    if (subEl) {
      const hasArtist = Boolean(media.artist.trim());
      if (subEl.hidden !== !hasArtist) subEl.hidden = !hasArtist;
      if (subEl.textContent !== media.artist) subEl.textContent = media.artist;
      if (subEl.title !== media.artist) subEl.title = media.artist;
    }

    const eq = card.querySelector<HTMLElement>('.eq-bars');
    if (eq) {
      eq.classList.toggle('is-playing', media.is_playing);
      if (palette.primary) {
        eq.style.setProperty('--eq-color', palette.primary);
      }
    }

    const playBtn = card.querySelector<HTMLButtonElement>('[data-wg-media="play"]');
    if (playBtn) {
      const nextPlaying = media.is_playing ? '1' : '0';
      if (playBtn.dataset.playing !== nextPlaying) {
        playBtn.dataset.playing = nextPlaying;
        playBtn.innerHTML = media.is_playing ? icons.pause(13) : icons.play(13);
        playBtn.title = media.is_playing ? tr('Пауза', 'Pause') : tr('Играть', 'Play');
      }
    }

    const prevBtn = card.querySelector<HTMLButtonElement>('[data-wg-media="prev"]');
    if (prevBtn) prevBtn.disabled = !media.can_prev;
    const nextBtn = card.querySelector<HTMLButtonElement>('[data-wg-media="next"]');
    if (nextBtn) nextBtn.disabled = !media.can_next;

    const muteBtn = card.querySelector<HTMLButtonElement>('[data-wg-media="mute"]');
    if (muteBtn) {
      if (muteBtn.dataset.volBucket !== volBucket) {
        muteBtn.dataset.volBucket = volBucket;
        muteBtn.innerHTML = volIcon;
      }
      const nextVolTitle = `${tr('Громкость', 'Volume')} ${volPct}%`;
      if (muteBtn.title !== nextVolTitle) muteBtn.title = nextVolTitle;
    }

    const fillEl = card.querySelector<HTMLElement>('[data-wg-progress-fill]');
    if (fillEl && media.duration_ms > 0) {
      const posMs = computeCurrentPositionMs(media);
      const pct = Math.min(100, Math.max(0, (posMs / media.duration_ms) * 100));
      fillEl.style.width = `${pct.toFixed(1)}%`;
    }
  });
}

export function patchWeatherMiniWidgets(
  root: HTMLElement,
  weather: WeatherPayload | null,
  canOpenWeatherTab: boolean,
): void {
  root.querySelectorAll<HTMLElement>('[data-widget-kind="weather_mini"]').forEach((cell) => {
    const card = cell.querySelector<HTMLElement>('.wg-weather');
    if (card) {
      card.outerHTML = renderWeatherMiniWidget(
        { id: cell.dataset.widgetId || '', kind: 'weather_mini', span: 'half' },
        weather,
        canOpenWeatherTab,
      );
    }
  });
}

// Перерисовывает карточку одного конкретного виджета внутри сетки без пересборки всей вкладки
export function patchSingleWidgetCard(
  root: HTMLElement,
  widget: TabWidgetInstance,
  ctx: WidgetsRenderContext,
): void {
  const cell = root.querySelector<HTMLElement>(
    `.wg-cell[data-widget-id="${CSS.escape(widget.id)}"]`,
  );
  if (!cell) return;
  const oldCard = cell.querySelector<HTMLElement>('.wg-card');
  if (!oldCard) return;
  oldCard.outerHTML = renderSingleWidget(widget, ctx);
}
