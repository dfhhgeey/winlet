import {
  renderSkinAvatarSvg,
  type PillSkinId,
  type PillSkinMood,
} from '../../core/skins';
import type {
  AgentsSnapshotPayload,
  MediaStatePayload,
  PillIndicatorsPayload,
  PillWidgetsConfig,
  RecordingStatePayload,
  ScreenshotConfig,
  SystemStatsPayload,
  TimerEntry,
  WeatherPayload,
} from '../../core/types';
import { icons } from '../../ui/icons';
import { renderEqualizerHtml } from '../media';
import { getWeatherIcon } from '../weather';

// Форматирует скорость сети в компактный вид (K или M)
export function formatCompactSpeed(bps: number): string {
  const kbps = bps / 1024;
  if (kbps < 1000) {
    return `${Math.round(kbps)}K`;
  }
  const mbps = kbps / 1024;
  return `${mbps >= 10 ? Math.round(mbps) : mbps.toFixed(1)}M`;
}

// Форматирует скорость сети для развёрнутой карточки
export function formatFullSpeed(bps: number): string {
  const kbps = bps / 1024;
  if (kbps < 1024) {
    return `${Math.round(kbps)} КБ/с`;
  }
  const mbps = kbps / 1024;
  return `${mbps.toFixed(1)} МБ/с`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatRecDuration(totalSec: number): string {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function truncatePillLabel(text: string, maxLen: number): string {
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

function formatCompactBytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb < 1) return `${Math.max(1, Math.round(bytes / 1024))}K`;
  if (mb < 1024) return `${mb >= 100 ? Math.round(mb) : mb.toFixed(1)}M`;
  return `${(mb / 1024).toFixed(1)}G`;
}

// Отрисовывает содержимое пилюли (Idle): индикаторы, время, погода, батарея/BT/метрики, обложка + эквалайзер
export function renderIdlePill(
  container: HTMLElement,
  timeStr: string,
  stats: SystemStatsPayload,
  pill: PillWidgetsConfig,
  media?: MediaStatePayload,
  mediaAccentRgb?: string,
  weather?: WeatherPayload | null,
  recording?: RecordingStatePayload,
  timers?: TimerEntry[],
  indicators?: PillIndicatorsPayload,
  copiedBadgeActive = false,
  unreadWinNotifs = 0,
  pillLyricLine: string | null = null,
  agentsSnap?: AgentsSnapshotPayload,
  pillSkin: PillSkinId = 'none',
  pillSkinColor = '',
  micAppLabel: string | null = null,
  currencyBadge: string | null = null,
): void {
  const centerItems: string[] = [];
  const showLiveLyric = Boolean(
    pill.show_pill_lyrics && media?.active && media.is_playing && pillLyricLine,
  );

  // 0. Индикаторы приватности (микрофон / камера заняты)
  if (pill.show_privacy && indicators) {
    const { mic_active, mic_apps, cam_active, cam_apps } = indicators.privacy;
    if (mic_active || cam_active) {
      const micText = mic_active && micAppLabel ? micAppLabel : '';
      const micHtml = mic_active
        ? `<span class="pill-privacy-dot is-mic${micText ? ' is-named' : ''}" title="Микрофон: ${escapeHtml(mic_apps.join(', ') || 'занят')}">${icons.mic(11)}${micText ? `<span class="pill-privacy-name">${escapeHtml(micText)}</span>` : ''}</span>`
        : '';
      const camHtml = cam_active
        ? `<span class="pill-privacy-dot is-cam" title="Камера: ${escapeHtml(cam_apps.join(', ') || 'занята')}">${icons.camera(11)}</span>`
        : '';
      centerItems.push(`<span class="idle-pill-group is-privacy">${micHtml}${camHtml}</span>`);
    }
  }

  // 0.1. Индикатор активной записи экрана в пилюле
  if (recording?.recording) {
    centerItems.push(`
      <span class="idle-pill-group is-recording" title="Идёт запись экрана (${recording.width}×${recording.height})">
        <span class="rec-live-dot"></span>
        <span class="idle-metric-val">${formatRecDuration(recording.elapsed_sec)}</span>
      </span>
    `);
  }

  // 0.2. Короткий индикатор «Скопировано» в пилюле
  if (pill.show_copied_badge && copiedBadgeActive) {
    centerItems.push(`
      <span class="idle-pill-group is-copied" title="Скопировано в буфер обмена">
        ${icons.check(12)}
        <span class="idle-metric-val">Скопировано</span>
      </span>
    `);
  }

  // 0.3. Прогресс активной загрузки (Steam с точным % или браузер)
  if (pill.show_downloads && indicators?.download) {
    const dl = indicators.download;
    const dlTooltip = `${dl.source}: ${dl.name}${dl.speed_bps > 0 ? ` · ${formatFullSpeed(dl.speed_bps)}` : ''}`;
    if (dl.percent !== null) {
      const radius = 5.5;
      const circ = 2 * Math.PI * radius;
      const offset = circ * (1 - Math.max(0, Math.min(1, dl.percent / 100)));
      centerItems.push(`
        <span class="idle-pill-group is-download" title="${escapeHtml(dlTooltip)}">
          <svg class="pill-dl-ring" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <circle class="pill-timer-track" cx="8" cy="8" r="${radius}" />
            <circle
              class="pill-dl-progress"
              cx="8"
              cy="8"
              r="${radius}"
              stroke-dasharray="${circ.toFixed(2)}"
              stroke-dashoffset="${offset.toFixed(2)}"
            />
          </svg>
          <span class="idle-metric-val">${dl.percent}%</span>
        </span>
      `);
    } else {
      const dlText =
        dl.speed_bps > 1024 ? `${formatCompactSpeed(dl.speed_bps)}/с` : formatCompactBytes(dl.downloaded_bytes);
      centerItems.push(`
        <span class="idle-pill-group is-download" title="${escapeHtml(dlTooltip)}">
          ${icons.download(12)}
          <span class="idle-metric-val">${dlText}</span>
        </span>
      `);
    }
  }

  // 0.4. Статус OBS Studio и Steam
  if (pill.show_apps_status && indicators) {
    if (indicators.obs.running) {
      const st = indicators.obs.state;
      const obsCls =
        st === 'streaming'
          ? 'is-obs-live'
          : st === 'recording'
            ? 'is-obs-rec'
            : st === 'replay'
              ? 'is-obs-replay'
              : 'is-obs-idle';
      const obsLabel =
        st === 'streaming'
          ? 'LIVE'
          : st === 'recording'
            ? 'OBS REC'
            : st === 'replay'
              ? 'OBS BUF'
              : 'OBS';
      const obsTitle =
        st === 'streaming'
          ? 'OBS Studio: идёт прямой эфир'
          : st === 'recording'
            ? 'OBS Studio: идёт запись'
            : st === 'replay'
              ? 'OBS Studio: активен буфер повтора'
              : 'OBS Studio запущен';
      centerItems.push(`
        <span class="idle-pill-group is-obs ${obsCls}" title="${obsTitle}">
          ${st === 'streaming' || st === 'recording' ? '<span class="rec-live-dot"></span>' : icons.radio(11)}
          <span class="idle-metric-val">${obsLabel}</span>
        </span>
      `);
    }

    if (indicators.steam.running && indicators.steam.game_name) {
      const gameShort = truncatePillLabel(indicators.steam.game_name, 13);
      centerItems.push(`
        <span class="idle-pill-group is-steam" title="Steam: ${escapeHtml(indicators.steam.game_name)}">
          ${icons.gamepad(12)}
          <span class="idle-metric-val">${escapeHtml(gameShort)}</span>
        </span>
      `);
    }
  }

  // 0.42. Активный статус ИИ-агента (Antigravity или OpenCode, Этап 18)
  if (agentsSnap) {
    const busyAgent =
      agentsSnap.pending_decisions.length > 0
        ? {
            label: agentsSnap.pending_decisions[0].label,
            state: 'waiting',
            detail: agentsSnap.pending_decisions[0].title,
          }
        : agentsSnap.active_agents.find(
            (a) => a.state === 'working' || a.state === 'thinking' || a.state === 'waiting',
          );

    if (busyAgent) {
      const isWait = busyAgent.state === 'waiting';
      centerItems.push(`
        <span class="idle-pill-group is-agent ${isWait ? 'is-agent-waiting' : 'is-agent-working'}" title="${escapeHtml(busyAgent.label)}: ${escapeHtml(busyAgent.detail)}">
          ${icons.bot(12)}
          <span class="idle-metric-val">${escapeHtml(busyAgent.label)}</span>
        </span>
      `);
    }
  }

  // 0.45. Счётчик непрочитанных уведомлений Windows
  if (pill.show_win_notifications && unreadWinNotifs > 0) {
    centerItems.push(`
      <span class="idle-pill-group is-win-notif" title="Новые уведомления Windows: ${unreadWinNotifs}">
        ${icons.bell(12)}
        <span class="idle-metric-val">${unreadWinNotifs}</span>
      </span>
    `);
  }

  // 0.5. Активный таймер или напоминание с кольцом прогресса в пилюле
  if (timers && timers.length > 0) {
    const nextTimer = timers[0];
    const total = Math.max(1, nextTimer.total_sec);
    const ratio = Math.max(0, Math.min(1, nextTimer.remaining_sec / total));
    const radius = 5.5;
    const circ = 2 * Math.PI * radius;
    const offset = circ * (1 - ratio);
    const urgent = nextTimer.remaining_sec <= 10;
    const cls = nextTimer.is_reminder ? 'is-reminder' : urgent ? 'is-urgent' : '';

    centerItems.push(`
      <span class="idle-pill-group is-timer ${cls}" title="${escapeHtml(nextTimer.label)}">
        <svg class="pill-timer-ring" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
          <circle class="pill-timer-track" cx="8" cy="8" r="${radius}" />
          <circle
            class="pill-timer-progress"
            cx="8"
            cy="8"
            r="${radius}"
            stroke-dasharray="${circ.toFixed(2)}"
            stroke-dashoffset="${offset.toFixed(2)}"
          />
        </svg>
        <span class="idle-metric-val">${formatRecDuration(nextTimer.remaining_sec)}</span>
      </span>
    `);
  }

  // 1. Время в пилюле остаётся без изменений
  centerItems.push(`
    <span class="idle-pill-group">
      ${icons.clock(13)}
      <span class="idle-time">${timeStr}</span>
    </span>
  `);

  // 1.5. Текущая строка синхронизированного текста песни прямо в пилюле (Этап 16)
  if (showLiveLyric && pillLyricLine) {
    const trimmedLyric = truncatePillLabel(pillLyricLine.trim(), 36);
    const lyricColorStyle = mediaAccentRgb ? `style="--lyric-accent: rgb(${mediaAccentRgb});"` : '';
    centerItems.push(`
      <span class="idle-pill-group is-pill-lyric" ${lyricColorStyle} title="${escapeHtml(pillLyricLine)}">
        <span class="pill-lyric-note">♪</span>
        <span class="pill-lyric-text">${escapeHtml(trimmedLyric)}</span>
      </span>
    `);
  }

  // 2. Погода (скрываем временно, только если в пилюле сейчас идёт строка текста песни)
  if (!showLiveLyric) {
    if (weather) {
      const wTitle = `${weather.city}: ${weather.condition}, ${weather.temp_c}°`;
      centerItems.push(`
        <span class="idle-pill-group idle-weather" title="${escapeHtml(wTitle)}">
          ${getWeatherIcon(weather.weather_code, weather.is_day, 13)}
          <span class="idle-metric-val">${weather.temp_c}°</span>
        </span>
      `);
    } else {
      centerItems.push(`
        <span class="idle-pill-group">
          ${icons.weather(13)}
          <span>—°</span>
        </span>
      `);
    }
  }

  // 3. Батарея ноутбука (скрывается на ПК и во время показа строки текста песни)
  if (!showLiveLyric && pill.show_battery && stats.battery && stats.battery.present) {
    const { percent, charging } = stats.battery;
    const stateClass = charging
      ? 'is-charging'
      : percent <= 15
        ? 'is-low-battery'
        : '';
    const batteryIcon = charging ? icons.batteryCharging(14) : icons.battery(14);
    centerItems.push(`
      <span class="idle-pill-group ${stateClass}" title="${charging ? 'Заряжается' : 'От батареи'}: ${percent}%">
        ${batteryIcon}
        <span class="idle-metric-val">${percent}%</span>
      </span>
    `);
  }

  // 4. Заряд подключённых Bluetooth-устройств
  if (!showLiveLyric && pill.show_bluetooth && stats.bluetooth.length > 0) {
    const primary = stats.bluetooth[0];
    const tooltip = stats.bluetooth
      .map((d) => `${d.name}: ${d.percent}%`)
      .join(', ');
    const extraSuffix =
      stats.bluetooth.length > 1 ? `+${stats.bluetooth.length - 1}` : '';
    centerItems.push(`
      <span class="idle-pill-group is-bt" title="${escapeHtml(tooltip)}">
        ${icons.headphones(13)}
        <span class="idle-metric-val">${primary.percent}%${extraSuffix}</span>
      </span>
    `);
  }

  // 5. Опциональная нагрузка CPU
  if (!showLiveLyric && pill.show_cpu && stats.cpu_percent !== null) {
    centerItems.push(`
      <span class="idle-pill-group idle-metric" title="Загрузка CPU: ${stats.cpu_percent}%">
        ${icons.cpu(12)}
        <span class="idle-metric-val">${stats.cpu_percent}%</span>
      </span>
    `);
  }

  // 6. Опциональное использование RAM
  if (!showLiveLyric && pill.show_ram && stats.ram_percent !== null) {
    const ramTitle =
      stats.ram_used_gb !== null && stats.ram_total_gb !== null
        ? `RAM: ${stats.ram_used_gb} / ${stats.ram_total_gb} ГБ`
        : `RAM: ${stats.ram_percent}%`;
    centerItems.push(`
      <span class="idle-pill-group idle-metric" title="${ramTitle}">
        ${icons.ram(12)}
        <span class="idle-metric-val">${stats.ram_percent}%</span>
      </span>
    `);
  }

  // 7. Опциональная скорость сети
  if (!showLiveLyric && pill.show_network && stats.network !== null) {
    const down = formatCompactSpeed(stats.network.down_bps);
    const up = formatCompactSpeed(stats.network.up_bps);
    centerItems.push(`
      <span class="idle-pill-group idle-net" title="Входящая: ${formatFullSpeed(stats.network.down_bps)}, Исходящая: ${formatFullSpeed(stats.network.up_bps)}">
        ${icons.network(12)}
        <span class="idle-metric-val">↓${down} ↑${up}</span>
      </span>
    `);
  }

  // 8. Раскладка клавиатуры и Caps Lock (этап 15)
  if (pill.show_keyboard && indicators?.keyboard.layout) {
    const { layout, caps_lock } = indicators.keyboard;
    centerItems.push(`
      <span class="idle-pill-group is-kbd" title="Раскладка: ${escapeHtml(layout)}${caps_lock ? ' · Caps Lock включён' : ''}">
        <span class="pill-kbd-lang">${escapeHtml(layout)}</span>
        ${caps_lock ? '<span class="pill-kbd-caps">CAPS</span>' : ''}
      </span>
    `);
  }

  // 9. Опциональный компактный курс валюты или крипты (#30)
  if (!showLiveLyric && pill.show_currency && currencyBadge) {
    centerItems.push(`
      <span class="idle-pill-group idle-currency" title="Курс ${escapeHtml(pill.currency_pair || 'USD/RUB')}">
        <span class="idle-metric-val">${escapeHtml(currencyBadge)}</span>
      </span>
    `);
  }

  const playingMedia = media && media.active && media.is_playing;
  const hasAlert = Boolean(
    recording?.recording ||
      (timers && timers.length > 0) ||
      indicators?.privacy.mic_active ||
      indicators?.privacy.cam_active ||
      (agentsSnap && agentsSnap.pending_decisions.length > 0),
  );
  const skinMood: PillSkinMood = playingMedia ? 'music' : hasAlert ? 'alert' : 'idle';
  const skinPetHtml =
    pillSkin !== 'none'
      ? `<span class="idle-skin-pet is-skin-${pillSkin} is-mood-${skinMood}">${renderSkinAvatarSvg(pillSkin, skinMood, 24, pillSkinColor)}</span>`
      : '';

  const leftMediaHtml = playingMedia
    ? media.thumbnail
      ? `<img class="idle-media-cover" src="${media.thumbnail}" alt="" />`
      : `<span class="idle-media-cover-fallback">${icons.music(11)}</span>`
    : '';
  const rightEqHtml = playingMedia
    ? `<span class="idle-media-eq">${renderEqualizerHtml(true, mediaAccentRgb)}</span>`
    : '';

  container.classList.toggle('has-skin', pillSkin !== 'none');
  container.innerHTML = `
    <div class="idle-inner ${playingMedia ? 'has-media' : ''} ${pillSkin !== 'none' ? 'has-skin' : ''}">
      ${skinPetHtml}
      ${leftMediaHtml}
      <div class="idle-center-items">${centerItems.join('<span class="idle-divider"></span>')}</div>
      ${rightEqHtml}
    </div>
  `;
}

// Вычисляет требуемую ширину пилюли по её содержимому
export function measureIdleWidth(container: HTMLElement): number {
  const inner = container.querySelector<HTMLElement>('.idle-inner');
  if (!inner) return 226;
  const hasMedia = inner.classList.contains('has-media');
  const hasSkin = inner.classList.contains('has-skin');
  const pad = hasSkin ? (hasMedia ? 20 : 22) : hasMedia ? 24 : 28;
  return Math.ceil(inner.scrollWidth + pad);
}

// Формирует карточки метрик и переключатели «В пилюле» для отдельной вкладки «Пилюля»
export function renderPillSettingsTab(
  stats: SystemStatsPayload,
  pill: PillWidgetsConfig,
  screenshot: ScreenshotConfig = { region_hotkey: 'Ctrl+Shift+S' },
): string {
  let batteryValue = 'От сети (ПК)';
  let batteryNote = 'Батарея не обнаружена';
  if (!pill.show_battery) {
    batteryValue = 'Скрыто';
    batteryNote = 'Отключено в пилюле';
  } else if (stats.battery?.present) {
    batteryValue = `${stats.battery.percent}%`;
    batteryNote = stats.battery.charging ? 'Заряжается' : 'От батареи';
  }

  const btCount = stats.bluetooth.length;
  const btValue = !pill.show_bluetooth
    ? 'Скрыто'
    : btCount > 0
      ? `${stats.bluetooth[0].percent}%`
      : 'Нет данных';
  const btNote = !pill.show_bluetooth
    ? 'Отключено в пилюле'
    : btCount > 0
      ? escapeHtml(stats.bluetooth.map((d) => `${d.name} (${d.percent}%)`).join(', '))
      : 'Нет подключённых устройств';

  const cpuValue =
    pill.show_cpu && stats.cpu_percent !== null ? `${stats.cpu_percent}%` : 'Выкл';
  const ramValue =
    pill.show_ram && stats.ram_percent !== null ? `${stats.ram_percent}%` : 'Выкл';
  const ramNote =
    pill.show_ram && stats.ram_used_gb !== null && stats.ram_total_gb !== null
      ? `${stats.ram_used_gb} / ${stats.ram_total_gb} ГБ`
      : 'Опциональная метрика';

  const netValue =
    pill.show_network && stats.network
      ? `↓ ${formatFullSpeed(stats.network.down_bps)}`
      : 'Выкл';
  const netNote =
    pill.show_network && stats.network
      ? `↑ ${formatFullSpeed(stats.network.up_bps)}`
      : 'Включите ниже для замера';

  const toggles: Array<{ key: keyof Omit<PillWidgetsConfig, 'metrics_interval_ms' | 'currency_pair'>; label: string }> = [
    { key: 'show_battery', label: 'Батарея' },
    { key: 'show_bluetooth', label: 'Bluetooth' },
    { key: 'show_cpu', label: 'CPU' },
    { key: 'show_ram', label: 'RAM' },
    { key: 'show_network', label: 'Сеть' },
  ];

  const togglesHtml = toggles
    .map(
      (item) => `
        <button
          type="button"
          class="pill-toggle-btn ${pill[item.key] ? 'is-on' : ''}"
          data-pill-toggle="${item.key}"
        >
          ${item.label}
        </button>
      `,
    )
    .join('');

  return `
    <div class="tab-panel tab-pill-settings" data-tab="pill">
      <div class="pill-tab-header">
        <div>
          <h3 class="pill-tab-title">Системные метрики и настройка пилюли</h3>
          <p class="pill-tab-sub">Выбирайте, какие индикаторы показывать в свёрнутой пилюле. Выключенные метрики не опрашивают систему.</p>
        </div>
      </div>

      <div class="stage-grid">
        <div class="stage-card">
          <div class="stage-card-title">Питание</div>
          <div class="stage-card-value">${batteryValue}</div>
          <div class="stage-card-note">${batteryNote}</div>
        </div>
        <div class="stage-card">
          <div class="stage-card-title">Bluetooth</div>
          <div class="stage-card-value">${btValue}</div>
          <div class="stage-card-note" title="${btNote}">${btNote}</div>
        </div>
        <div class="stage-card">
          <div class="stage-card-title">CPU / RAM</div>
          <div class="stage-card-value">${cpuValue} · ${ramValue}</div>
          <div class="stage-card-note">${ramNote}</div>
        </div>
        <div class="stage-card">
          <div class="stage-card-title">Сеть</div>
          <div class="stage-card-value">${netValue}</div>
          <div class="stage-card-note">${netNote}</div>
        </div>
      </div>

      <div class="pill-config-bar">
        <span class="pill-config-label">Показывать в пилюле:</span>
        <div class="pill-config-toggles">${togglesHtml}</div>
      </div>

      <div class="pill-config-bar pill-hotkey-bar">
        <span class="pill-config-label">Хоткей области:</span>
        <div class="pill-hotkey-controls">
          <input
            type="text"
            id="screenshot-hotkey-input"
            class="pill-hotkey-input"
            value="${escapeHtml(screenshot.region_hotkey)}"
            readonly
            title="Кликните и нажмите сочетание клавиш (например Ctrl+Shift+S)"
          />
          <button type="button" class="pill-toggle-btn" data-hotkey-preset="Ctrl+Shift+S">Ctrl+Shift+S</button>
          <button type="button" class="pill-toggle-btn" data-hotkey-preset="Alt+Shift+S">Alt+Shift+S</button>
          <button type="button" class="pill-toggle-btn" data-hotkey-preset="Ctrl+Alt+S">Ctrl+Alt+S</button>
        </div>
      </div>
    </div>
  `;
}
