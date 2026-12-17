import { tr } from '../../core/i18n';
import {
  normalizeSkinColor,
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
    return `${Math.round(kbps)} ${tr('КБ/с', 'KB/s')}`;
  }
  const mbps = kbps / 1024;
  return `${mbps.toFixed(1)} ${tr('МБ/с', 'MB/s')}`;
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

function setHidden(el: HTMLElement, hidden: boolean): void {
  if (el.hidden !== hidden) el.hidden = hidden;
}

function setSvgHidden(el: SVGElement, hidden: boolean): void {
  const val = hidden ? 'none' : '';
  if (el.style.display !== val) el.style.display = val;
}

function setText(el: Element, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

function setTitle(el: HTMLElement, title: string): void {
  if (el.title !== title) el.title = title;
}

function setClass(el: Element, cls: string, on: boolean): void {
  if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
}

function setAttr(el: Element, name: string, val: string): void {
  if (el.getAttribute(name) !== val) el.setAttribute(name, val);
}

const RING_RADIUS = 5.5;
const RING_CIRC = 2 * Math.PI * RING_RADIUS;
const RING_CIRC_STR = RING_CIRC.toFixed(2);

interface CenterSlotRef {
  el: HTMLElement;
  divider: HTMLElement | null;
}

interface IdlePillDom {
  inner: HTMLElement;
  skinPet: HTMLElement;
  skinSvg: SVGSVGElement | null;
  lastSkinKey: string;
  lastSkinId: PillSkinId | '';
  lastSkinMood: PillSkinMood | '';

  coverImg: HTMLImageElement;
  coverFallback: HTMLElement;
  lastCoverSrc: string;

  eqWrap: HTMLElement;
  eqBars: HTMLElement;
  lastEqColor: string;

  centerSlots: CenterSlotRef[];

  privacyGroup: HTMLElement;
  micDot: HTMLElement;
  micName: HTMLElement;
  camDot: HTMLElement;

  recGroup: HTMLElement;
  recVal: HTMLElement;

  copiedGroup: HTMLElement;
  copiedVal: HTMLElement;

  dlGroup: HTMLElement;
  dlRingSvg: SVGSVGElement;
  dlRingProg: SVGCircleElement;
  dlArrowIcon: HTMLElement;
  dlVal: HTMLElement;

  obsGroup: HTMLElement;
  obsDot: HTMLElement;
  obsIcon: HTMLElement;
  obsVal: HTMLElement;

  steamGroup: HTMLElement;
  steamVal: HTMLElement;

  agentGroup: HTMLElement;
  agentVal: HTMLElement;

  winNotifGroup: HTMLElement;
  winNotifVal: HTMLElement;

  timerGroup: HTMLElement;
  timerRingProg: SVGCircleElement;
  timerVal: HTMLElement;

  clockGroup: HTMLElement;
  clockTime: HTMLElement;

  lyricGroup: HTMLElement;
  lyricText: HTMLElement;
  lastLyricAccent: string;

  weatherGroup: HTMLElement;
  weatherIcon: HTMLElement;
  weatherVal: HTMLElement;
  lastWeatherIconKey: string;

  batGroup: HTMLElement;
  batIconNormal: HTMLElement;
  batIconCharge: HTMLElement;
  batVal: HTMLElement;

  btGroup: HTMLElement;
  btVal: HTMLElement;

  cpuGroup: HTMLElement;
  cpuVal: HTMLElement;

  ramGroup: HTMLElement;
  ramVal: HTMLElement;

  netGroup: HTMLElement;
  netVal: HTMLElement;

  kbdGroup: HTMLElement;
  kbdLang: HTMLElement;
  kbdCaps: HTMLElement;

  currencyGroup: HTMLElement;
  currencyVal: HTMLElement;
}

const idleDomCache = new WeakMap<HTMLElement, IdlePillDom>();

function ensureIdlePillDom(container: HTMLElement): IdlePillDom {
  const cached = idleDomCache.get(container);
  if (cached && cached.inner.parentElement === container) {
    return cached;
  }

  container.innerHTML = `
    <div class="idle-inner">
      <span class="idle-skin-pet" hidden></span>
      <img class="idle-media-cover" alt="" hidden />
      <span class="idle-media-cover-fallback" hidden>${icons.music(11)}</span>
      <div class="idle-center-items">
        <span class="idle-pill-group is-privacy" data-slot="privacy" hidden>
          <span class="pill-privacy-dot is-mic" hidden>${icons.mic(11)}<span class="pill-privacy-name" hidden></span></span>
          <span class="pill-privacy-dot is-cam" hidden>${icons.camera(11)}</span>
        </span>
        <span class="idle-divider" hidden></span>
        <span class="idle-pill-group is-recording" data-slot="rec" hidden>
          <span class="rec-live-dot"></span>
          <span class="idle-metric-val">00:00</span>
        </span>
        <span class="idle-divider" hidden></span>
        <span class="idle-pill-group is-copied" data-slot="copied" hidden>
          ${icons.check(12)}
          <span class="idle-metric-val"></span>
        </span>
        <span class="idle-divider" hidden></span>
        <span class="idle-pill-group is-download" data-slot="dl" hidden>
          <svg class="pill-dl-ring" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <circle class="pill-timer-track" cx="8" cy="8" r="${RING_RADIUS}" />
            <circle class="pill-dl-progress" cx="8" cy="8" r="${RING_RADIUS}" stroke-dasharray="${RING_CIRC_STR}" stroke-dashoffset="${RING_CIRC_STR}" />
          </svg>
          <span class="idle-icon-slot" data-dl-arrow hidden>${icons.download(12)}</span>
          <span class="idle-metric-val"></span>
        </span>
        <span class="idle-divider" hidden></span>
        <span class="idle-pill-group is-obs" data-slot="obs" hidden>
          <span class="rec-live-dot" hidden></span>
          <span class="idle-icon-slot" data-obs-icon hidden>${icons.radio(11)}</span>
          <span class="idle-metric-val"></span>
        </span>
        <span class="idle-divider" hidden></span>
        <span class="idle-pill-group is-steam" data-slot="steam" hidden>
          ${icons.gamepad(12)}
          <span class="idle-metric-val"></span>
        </span>
        <span class="idle-divider" hidden></span>
        <span class="idle-pill-group is-agent" data-slot="agent" hidden>
          ${icons.bot(12)}
          <span class="idle-metric-val"></span>
        </span>
        <span class="idle-divider" hidden></span>
        <span class="idle-pill-group is-win-notif" data-slot="win-notif" hidden>
          ${icons.bell(12)}
          <span class="idle-metric-val"></span>
        </span>
        <span class="idle-divider" hidden></span>
        <span class="idle-pill-group is-timer" data-slot="timer" hidden>
          <svg class="pill-timer-ring" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
            <circle class="pill-timer-track" cx="8" cy="8" r="${RING_RADIUS}" />
            <circle class="pill-timer-progress" cx="8" cy="8" r="${RING_RADIUS}" stroke-dasharray="${RING_CIRC_STR}" stroke-dashoffset="${RING_CIRC_STR}" />
          </svg>
          <span class="idle-metric-val"></span>
        </span>
        <span class="idle-divider" hidden></span>
        <span class="idle-pill-group" data-slot="clock">
          ${icons.clock(13)}
          <span class="idle-time">--:--</span>
        </span>
        <span class="idle-divider" hidden></span>
        <span class="idle-pill-group is-pill-lyric" data-slot="lyric" hidden>
          <span class="pill-lyric-note">♪</span>
          <span class="pill-lyric-text"></span>
        </span>
        <span class="idle-divider" hidden></span>
        <span class="idle-pill-group" data-slot="weather">
          <span class="idle-icon-slot" data-weather-icon>${icons.weather(13)}</span>
          <span class="idle-metric-val">—°</span>
        </span>
        <span class="idle-divider" hidden></span>
        <span class="idle-pill-group" data-slot="battery" hidden>
          <span class="idle-icon-slot" data-bat-normal>${icons.battery(14)}</span>
          <span class="idle-icon-slot" data-bat-charge hidden>${icons.batteryCharging(14)}</span>
          <span class="idle-metric-val"></span>
        </span>
        <span class="idle-divider" hidden></span>
        <span class="idle-pill-group is-bt" data-slot="bt" hidden>
          ${icons.headphones(13)}
          <span class="idle-metric-val"></span>
        </span>
        <span class="idle-divider" hidden></span>
        <span class="idle-pill-group idle-metric" data-slot="cpu" hidden>
          ${icons.cpu(12)}
          <span class="idle-metric-val"></span>
        </span>
        <span class="idle-divider" hidden></span>
        <span class="idle-pill-group idle-metric" data-slot="ram" hidden>
          ${icons.ram(12)}
          <span class="idle-metric-val"></span>
        </span>
        <span class="idle-divider" hidden></span>
        <span class="idle-pill-group idle-net" data-slot="net" hidden>
          ${icons.network(12)}
          <span class="idle-metric-val"></span>
        </span>
        <span class="idle-divider" hidden></span>
        <span class="idle-pill-group is-kbd" data-slot="kbd" hidden>
          <span class="pill-kbd-lang"></span>
          <span class="pill-kbd-caps" hidden>CAPS</span>
        </span>
        <span class="idle-divider" hidden></span>
        <span class="idle-pill-group idle-currency" data-slot="currency" hidden>
          <span class="idle-metric-val"></span>
        </span>
      </div>
      <span class="idle-media-eq" hidden>${renderEqualizerHtml(false)}</span>
    </div>
  `;

  const inner = container.querySelector<HTMLElement>('.idle-inner')!;
  const centerWrap = inner.querySelector<HTMLElement>('.idle-center-items')!;
  const slotEls = Array.from(centerWrap.querySelectorAll<HTMLElement>(':scope > .idle-pill-group'));
  const centerSlots: CenterSlotRef[] = slotEls.map((el) => {
    const prev = el.previousElementSibling;
    return {
      el,
      divider: prev && prev.classList.contains('idle-divider') ? (prev as HTMLElement) : null,
    };
  });

  const slot = (name: string): HTMLElement =>
    centerWrap.querySelector<HTMLElement>(`[data-slot="${name}"]`)!;

  const privacyGroup = slot('privacy');
  const recGroup = slot('rec');
  const copiedGroup = slot('copied');
  const dlGroup = slot('dl');
  const obsGroup = slot('obs');
  const steamGroup = slot('steam');
  const agentGroup = slot('agent');
  const winNotifGroup = slot('win-notif');
  const timerGroup = slot('timer');
  const clockGroup = slot('clock');
  const lyricGroup = slot('lyric');
  const weatherGroup = slot('weather');
  const batGroup = slot('battery');
  const btGroup = slot('bt');
  const cpuGroup = slot('cpu');
  const ramGroup = slot('ram');
  const netGroup = slot('net');
  const kbdGroup = slot('kbd');
  const currencyGroup = slot('currency');
  const eqWrap = inner.querySelector<HTMLElement>('.idle-media-eq')!;

  const dom: IdlePillDom = {
    inner,
    skinPet: inner.querySelector<HTMLElement>('.idle-skin-pet')!,
    skinSvg: null,
    lastSkinKey: '',
    lastSkinId: '',
    lastSkinMood: '',

    coverImg: inner.querySelector<HTMLImageElement>('.idle-media-cover')!,
    coverFallback: inner.querySelector<HTMLElement>('.idle-media-cover-fallback')!,
    lastCoverSrc: '',

    eqWrap,
    eqBars: eqWrap.querySelector<HTMLElement>('.eq-bars')!,
    lastEqColor: '',

    centerSlots,

    privacyGroup,
    micDot: privacyGroup.querySelector<HTMLElement>('.is-mic')!,
    micName: privacyGroup.querySelector<HTMLElement>('.pill-privacy-name')!,
    camDot: privacyGroup.querySelector<HTMLElement>('.is-cam')!,

    recGroup,
    recVal: recGroup.querySelector<HTMLElement>('.idle-metric-val')!,

    copiedGroup,
    copiedVal: copiedGroup.querySelector<HTMLElement>('.idle-metric-val')!,

    dlGroup,
    dlRingSvg: dlGroup.querySelector<SVGSVGElement>('.pill-dl-ring')!,
    dlRingProg: dlGroup.querySelector<SVGCircleElement>('.pill-dl-progress')!,
    dlArrowIcon: dlGroup.querySelector<HTMLElement>('[data-dl-arrow]')!,
    dlVal: dlGroup.querySelector<HTMLElement>('.idle-metric-val')!,

    obsGroup,
    obsDot: obsGroup.querySelector<HTMLElement>('.rec-live-dot')!,
    obsIcon: obsGroup.querySelector<HTMLElement>('[data-obs-icon]')!,
    obsVal: obsGroup.querySelector<HTMLElement>('.idle-metric-val')!,

    steamGroup,
    steamVal: steamGroup.querySelector<HTMLElement>('.idle-metric-val')!,

    agentGroup,
    agentVal: agentGroup.querySelector<HTMLElement>('.idle-metric-val')!,

    winNotifGroup,
    winNotifVal: winNotifGroup.querySelector<HTMLElement>('.idle-metric-val')!,

    timerGroup,
    timerRingProg: timerGroup.querySelector<SVGCircleElement>('.pill-timer-progress')!,
    timerVal: timerGroup.querySelector<HTMLElement>('.idle-metric-val')!,

    clockGroup,
    clockTime: clockGroup.querySelector<HTMLElement>('.idle-time')!,

    lyricGroup,
    lyricText: lyricGroup.querySelector<HTMLElement>('.pill-lyric-text')!,
    lastLyricAccent: '',

    weatherGroup,
    weatherIcon: weatherGroup.querySelector<HTMLElement>('[data-weather-icon]')!,
    weatherVal: weatherGroup.querySelector<HTMLElement>('.idle-metric-val')!,
    lastWeatherIconKey: 'none',

    batGroup,
    batIconNormal: batGroup.querySelector<HTMLElement>('[data-bat-normal]')!,
    batIconCharge: batGroup.querySelector<HTMLElement>('[data-bat-charge]')!,
    batVal: batGroup.querySelector<HTMLElement>('.idle-metric-val')!,

    btGroup,
    btVal: btGroup.querySelector<HTMLElement>('.idle-metric-val')!,

    cpuGroup,
    cpuVal: cpuGroup.querySelector<HTMLElement>('.idle-metric-val')!,

    ramGroup,
    ramVal: ramGroup.querySelector<HTMLElement>('.idle-metric-val')!,

    netGroup,
    netVal: netGroup.querySelector<HTMLElement>('.idle-metric-val')!,

    kbdGroup,
    kbdLang: kbdGroup.querySelector<HTMLElement>('.pill-kbd-lang')!,
    kbdCaps: kbdGroup.querySelector<HTMLElement>('.pill-kbd-caps')!,

    currencyGroup,
    currencyVal: currencyGroup.querySelector<HTMLElement>('.idle-metric-val')!,
  };

  idleDomCache.set(container, dom);
  return dom;
}

// Точечно обновляет содержимое пилюли (Idle) без пересоздания DOM и сброса CSS-анимаций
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
  const dom = ensureIdlePillDom(container);
  const showLiveLyric = Boolean(
    pill.show_pill_lyrics && media?.active && media.is_playing && pillLyricLine,
  );

  // 0. Индикаторы приватности (микрофон / камера заняты)
  if (pill.show_privacy && indicators) {
    const { mic_active, mic_apps, cam_active, cam_apps } = indicators.privacy;
    if (mic_active || cam_active) {
      setHidden(dom.privacyGroup, false);
      setHidden(dom.micDot, !mic_active);
      if (mic_active) {
        const micText = micAppLabel || '';
        setClass(dom.micDot, 'is-named', Boolean(micText));
        setHidden(dom.micName, !micText);
        if (micText) setText(dom.micName, micText);
        setTitle(
          dom.micDot,
          `${tr('Микрофон', 'Microphone')}: ${mic_apps.join(', ') || tr('занят', 'in use')}`,
        );
      }
      setHidden(dom.camDot, !cam_active);
      if (cam_active) {
        setTitle(
          dom.camDot,
          `${tr('Камера', 'Camera')}: ${cam_apps.join(', ') || tr('занята', 'in use')}`,
        );
      }
    } else {
      setHidden(dom.privacyGroup, true);
    }
  } else {
    setHidden(dom.privacyGroup, true);
  }

  // 0.1. Индикатор активной записи экрана в пилюле
  if (recording?.recording) {
    setHidden(dom.recGroup, false);
    setTitle(
      dom.recGroup,
      `${tr('Идёт запись экрана', 'Screen recording')} (${recording.width}×${recording.height})`,
    );
    setText(dom.recVal, formatRecDuration(recording.elapsed_sec));
  } else {
    setHidden(dom.recGroup, true);
  }

  // 0.2. Короткий индикатор «Скопировано» в пилюле
  if (pill.show_copied_badge && copiedBadgeActive) {
    setHidden(dom.copiedGroup, false);
    setTitle(dom.copiedGroup, tr('Скопировано в буфер обмена', 'Copied to clipboard'));
    setText(dom.copiedVal, tr('Скопировано', 'Copied'));
  } else {
    setHidden(dom.copiedGroup, true);
  }

  // 0.3. Прогресс активной загрузки (Steam с точным % или браузер)
  if (pill.show_downloads && indicators?.download) {
    const dl = indicators.download;
    const dlTooltip = `${dl.source}: ${dl.name}${dl.speed_bps > 0 ? ` · ${formatFullSpeed(dl.speed_bps)}` : ''}`;
    setHidden(dom.dlGroup, false);
    setTitle(dom.dlGroup, dlTooltip);
    if (dl.percent !== null) {
      const offset = RING_CIRC * (1 - Math.max(0, Math.min(1, dl.percent / 100)));
      setSvgHidden(dom.dlRingSvg, false);
      setHidden(dom.dlArrowIcon, true);
      setAttr(dom.dlRingProg, 'stroke-dashoffset', offset.toFixed(2));
      setText(dom.dlVal, `${dl.percent}%`);
    } else {
      const dlText =
        dl.speed_bps > 1024
          ? `${formatCompactSpeed(dl.speed_bps)}${tr('/с', '/s')}`
          : formatCompactBytes(dl.downloaded_bytes);
      setSvgHidden(dom.dlRingSvg, true);
      setHidden(dom.dlArrowIcon, false);
      setText(dom.dlVal, dlText);
    }
  } else {
    setHidden(dom.dlGroup, true);
  }

  // 0.4. Статус OBS Studio и Steam
  if (pill.show_apps_status && indicators?.obs.running) {
    const st = indicators.obs.state;
    const isLive = st === 'streaming';
    const isRec = st === 'recording';
    const isReplay = st === 'replay';
    const obsLabel = isLive ? 'LIVE' : isRec ? 'OBS REC' : isReplay ? 'OBS BUF' : 'OBS';
    const obsTitle = isLive
      ? tr('OBS Studio: идёт прямой эфир', 'OBS Studio: live streaming')
      : isRec
        ? tr('OBS Studio: идёт запись', 'OBS Studio: recording')
        : isReplay
          ? tr('OBS Studio: активен буфер повтора', 'OBS Studio: replay buffer active')
          : tr('OBS Studio запущен', 'OBS Studio running');
    const showDot = isLive || isRec;

    setHidden(dom.obsGroup, false);
    setTitle(dom.obsGroup, obsTitle);
    setClass(dom.obsGroup, 'is-obs-live', isLive);
    setClass(dom.obsGroup, 'is-obs-rec', isRec);
    setClass(dom.obsGroup, 'is-obs-replay', isReplay);
    setClass(dom.obsGroup, 'is-obs-idle', !isLive && !isRec && !isReplay);
    setHidden(dom.obsDot, !showDot);
    setHidden(dom.obsIcon, showDot);
    setText(dom.obsVal, obsLabel);
  } else {
    setHidden(dom.obsGroup, true);
  }

  if (pill.show_apps_status && indicators?.steam.running && indicators.steam.game_name) {
    setHidden(dom.steamGroup, false);
    setTitle(dom.steamGroup, `Steam: ${indicators.steam.game_name}`);
    setText(dom.steamVal, truncatePillLabel(indicators.steam.game_name, 13));
  } else {
    setHidden(dom.steamGroup, true);
  }

  // 0.42. Активный статус ИИ-агента (Antigravity или OpenCode, Этап 18)
  const busyAgent = agentsSnap
    ? agentsSnap.pending_decisions.length > 0
      ? {
          label: agentsSnap.pending_decisions[0].label,
          state: 'waiting',
          detail: agentsSnap.pending_decisions[0].title,
        }
      : agentsSnap.active_agents.find(
          (a) => a.state === 'working' || a.state === 'thinking' || a.state === 'waiting',
        )
    : undefined;

  if (busyAgent) {
    const isWait = busyAgent.state === 'waiting';
    setHidden(dom.agentGroup, false);
    setClass(dom.agentGroup, 'is-agent-waiting', isWait);
    setClass(dom.agentGroup, 'is-agent-working', !isWait);
    setTitle(dom.agentGroup, `${busyAgent.label}: ${busyAgent.detail}`);
    setText(dom.agentVal, busyAgent.label);
  } else {
    setHidden(dom.agentGroup, true);
  }

  // 0.45. Счётчик непрочитанных уведомлений Windows
  if (pill.show_win_notifications && unreadWinNotifs > 0) {
    setHidden(dom.winNotifGroup, false);
    setTitle(
      dom.winNotifGroup,
      `${tr('Новые уведомления Windows', 'Unread Windows notifications')}: ${unreadWinNotifs}`,
    );
    setText(dom.winNotifVal, String(unreadWinNotifs));
  } else {
    setHidden(dom.winNotifGroup, true);
  }

  // 0.5. Активный таймер или напоминание с кольцом прогресса в пилюле
  if (timers && timers.length > 0) {
    const nextTimer = timers[0];
    const total = Math.max(1, nextTimer.total_sec);
    const ratio = Math.max(0, Math.min(1, nextTimer.remaining_sec / total));
    const offset = RING_CIRC * (1 - ratio);
    const urgent = !nextTimer.is_reminder && nextTimer.remaining_sec <= 10;

    setHidden(dom.timerGroup, false);
    setClass(dom.timerGroup, 'is-reminder', nextTimer.is_reminder);
    setClass(dom.timerGroup, 'is-urgent', urgent);
    setTitle(dom.timerGroup, nextTimer.label);
    setAttr(dom.timerRingProg, 'stroke-dashoffset', offset.toFixed(2));
    setText(dom.timerVal, formatRecDuration(nextTimer.remaining_sec));
  } else {
    setHidden(dom.timerGroup, true);
  }

  // 1. Время в пилюле остаётся без изменений
  setText(dom.clockTime, timeStr);

  // 1.5. Текущая строка синхронизированного текста песни прямо в пилюле (Этап 16)
  if (showLiveLyric && pillLyricLine) {
    setHidden(dom.lyricGroup, false);
    setTitle(dom.lyricGroup, pillLyricLine);
    const accent = mediaAccentRgb ? `rgb(${mediaAccentRgb})` : '';
    if (accent !== dom.lastLyricAccent) {
      dom.lastLyricAccent = accent;
      if (accent) {
        dom.lyricGroup.style.setProperty('--lyric-accent', accent);
      } else {
        dom.lyricGroup.style.removeProperty('--lyric-accent');
      }
    }
    setText(dom.lyricText, truncatePillLabel(pillLyricLine.trim(), 36));
  } else {
    setHidden(dom.lyricGroup, true);
  }

  // 2. Погода (скрываем временно, только если в пилюле сейчас идёт строка текста песни)
  if (!showLiveLyric) {
    setHidden(dom.weatherGroup, false);
    if (weather) {
      const wKey = `${weather.weather_code}:${weather.is_day}`;
      if (wKey !== dom.lastWeatherIconKey) {
        dom.lastWeatherIconKey = wKey;
        dom.weatherIcon.innerHTML = getWeatherIcon(weather.weather_code, weather.is_day, 13);
      }
      setClass(dom.weatherGroup, 'idle-weather', true);
      setTitle(dom.weatherGroup, `${weather.city}: ${weather.condition}, ${weather.temp_c}°`);
      setClass(dom.weatherVal, 'idle-metric-val', true);
      setText(dom.weatherVal, `${weather.temp_c}°`);
    } else {
      if (dom.lastWeatherIconKey !== 'none') {
        dom.lastWeatherIconKey = 'none';
        dom.weatherIcon.innerHTML = icons.weather(13);
      }
      setClass(dom.weatherGroup, 'idle-weather', false);
      setTitle(dom.weatherGroup, '');
      setClass(dom.weatherVal, 'idle-metric-val', false);
      setText(dom.weatherVal, '—°');
    }
  } else {
    setHidden(dom.weatherGroup, true);
  }

  // 3. Батарея ноутбука (скрывается на ПК и во время показа строки текста песни)
  if (!showLiveLyric && pill.show_battery && stats.battery && stats.battery.present) {
    const { percent, charging } = stats.battery;
    setHidden(dom.batGroup, false);
    setClass(dom.batGroup, 'is-charging', charging);
    setClass(dom.batGroup, 'is-low-battery', !charging && percent <= 15);
    setTitle(
      dom.batGroup,
      `${charging ? tr('Заряжается', 'Charging') : tr('От батареи', 'On battery')}: ${percent}%`,
    );
    setHidden(dom.batIconNormal, charging);
    setHidden(dom.batIconCharge, !charging);
    setText(dom.batVal, `${percent}%`);
  } else {
    setHidden(dom.batGroup, true);
  }

  // 4. Заряд подключённых Bluetooth-устройств
  if (!showLiveLyric && pill.show_bluetooth && stats.bluetooth.length > 0) {
    const primary = stats.bluetooth[0];
    const tooltip = stats.bluetooth.map((d) => `${d.name}: ${d.percent}%`).join(', ');
    const extraSuffix = stats.bluetooth.length > 1 ? `+${stats.bluetooth.length - 1}` : '';
    setHidden(dom.btGroup, false);
    setTitle(dom.btGroup, tooltip);
    setText(dom.btVal, `${primary.percent}%${extraSuffix}`);
  } else {
    setHidden(dom.btGroup, true);
  }

  // 5. Опциональная нагрузка CPU
  if (!showLiveLyric && pill.show_cpu && stats.cpu_percent !== null) {
    setHidden(dom.cpuGroup, false);
    setTitle(dom.cpuGroup, `${tr('Загрузка CPU', 'CPU usage')}: ${stats.cpu_percent}%`);
    setText(dom.cpuVal, `${stats.cpu_percent}%`);
  } else {
    setHidden(dom.cpuGroup, true);
  }

  // 6. Опциональное использование RAM
  if (!showLiveLyric && pill.show_ram && stats.ram_percent !== null) {
    const ramTitle =
      stats.ram_used_gb !== null && stats.ram_total_gb !== null
        ? `RAM: ${stats.ram_used_gb} / ${stats.ram_total_gb} ${tr('ГБ', 'GB')}`
        : `RAM: ${stats.ram_percent}%`;
    setHidden(dom.ramGroup, false);
    setTitle(dom.ramGroup, ramTitle);
    setText(dom.ramVal, `${stats.ram_percent}%`);
  } else {
    setHidden(dom.ramGroup, true);
  }

  // 7. Опциональная скорость сети
  if (!showLiveLyric && pill.show_network && stats.network !== null) {
    const down = formatCompactSpeed(stats.network.down_bps);
    const up = formatCompactSpeed(stats.network.up_bps);
    setHidden(dom.netGroup, false);
    setTitle(
      dom.netGroup,
      `${tr('Входящая', 'Down')}: ${formatFullSpeed(stats.network.down_bps)}, ${tr('Исходящая', 'Up')}: ${formatFullSpeed(stats.network.up_bps)}`,
    );
    setText(dom.netVal, `↓${down} ↑${up}`);
  } else {
    setHidden(dom.netGroup, true);
  }

  // 8. Раскладка клавиатуры и Caps Lock (этап 15)
  if (pill.show_keyboard && indicators?.keyboard.layout) {
    const { layout, caps_lock } = indicators.keyboard;
    setHidden(dom.kbdGroup, false);
    setTitle(
      dom.kbdGroup,
      `${tr('Раскладка', 'Layout')}: ${layout}${caps_lock ? tr(' · Caps Lock включён', ' · Caps Lock on') : ''}`,
    );
    setText(dom.kbdLang, layout);
    setHidden(dom.kbdCaps, !caps_lock);
  } else {
    setHidden(dom.kbdGroup, true);
  }

  // 9. Опциональный компактный курс валюты или крипты (#30)
  if (!showLiveLyric && pill.show_currency && currencyBadge) {
    setHidden(dom.currencyGroup, false);
    setTitle(dom.currencyGroup, `${tr('Курс', 'Rate')} ${pill.currency_pair || 'USD/RUB'}`);
    setText(dom.currencyVal, currencyBadge);
  } else {
    setHidden(dom.currencyGroup, true);
  }

  // Обновляем разделители точечно по видимым элементам
  let hasPrevVisible = false;
  for (const entry of dom.centerSlots) {
    const visible = !entry.el.hidden;
    if (entry.divider) {
      setHidden(entry.divider, !(visible && hasPrevVisible));
    }
    if (visible) hasPrevVisible = true;
  }

  // Жилец пилюли: пересоздаём SVG ТОЛЬКО при смене pillSkin или pillSkinColor
  const playingMedia = Boolean(media && media.active && media.is_playing);
  const hasAlert = Boolean(
    recording?.recording ||
      (timers && timers.length > 0) ||
      indicators?.privacy.mic_active ||
      indicators?.privacy.cam_active ||
      (agentsSnap && agentsSnap.pending_decisions.length > 0),
  );
  const skinMood: PillSkinMood = playingMedia ? 'music' : hasAlert ? 'alert' : 'idle';
  const cleanColor = normalizeSkinColor(pillSkinColor);
  const hasSkin = pillSkin !== 'none';

  setClass(container, 'has-skin', hasSkin);
  setClass(dom.inner, 'has-skin', hasSkin);
  setHidden(dom.skinPet, !hasSkin);

  if (!hasSkin) {
    if (dom.lastSkinKey !== 'none:') {
      if (dom.lastSkinId) {
        dom.skinPet.classList.remove(`is-skin-${dom.lastSkinId}`);
      }
      dom.skinPet.innerHTML = '';
      dom.skinSvg = null;
      dom.lastSkinKey = 'none:';
      dom.lastSkinId = '';
      dom.lastSkinMood = '';
    }
  } else {
    const skinKey = `${pillSkin}:${cleanColor}`;
    if (skinKey !== dom.lastSkinKey) {
      if (dom.lastSkinId && dom.lastSkinId !== pillSkin) {
        dom.skinPet.classList.remove(`is-skin-${dom.lastSkinId}`);
      }
      setClass(dom.skinPet, `is-skin-${pillSkin}`, true);
      dom.skinPet.dataset.skin = pillSkin;
      dom.skinPet.innerHTML = renderSkinAvatarSvg(pillSkin, skinMood, 24, cleanColor);
      dom.skinSvg = dom.skinPet.querySelector<SVGSVGElement>('.skin-avatar-svg');
      dom.lastSkinKey = skinKey;
      dom.lastSkinId = pillSkin;
      dom.lastSkinMood = '';
    }

    if (skinMood !== dom.lastSkinMood) {
      dom.lastSkinMood = skinMood;
      dom.skinPet.dataset.mood = skinMood;
      setClass(dom.skinPet, 'is-mood-idle', skinMood === 'idle');
      setClass(dom.skinPet, 'is-mood-music', skinMood === 'music');
      setClass(dom.skinPet, 'is-mood-alert', skinMood === 'alert');
      if (dom.skinSvg) {
        dom.skinSvg.dataset.mood = skinMood;
        setClass(dom.skinSvg, 'is-mood-idle', skinMood === 'idle');
        setClass(dom.skinSvg, 'is-mood-music', skinMood === 'music');
        setClass(dom.skinSvg, 'is-mood-alert', skinMood === 'alert');
      }
    }
  }

  // Левая обложка и правый эквалайзер обновляются точечно без сброса анимации полосок
  setClass(dom.inner, 'has-media', playingMedia);
  if (playingMedia && media?.thumbnail) {
    if (media.thumbnail !== dom.lastCoverSrc) {
      dom.lastCoverSrc = media.thumbnail;
      dom.coverImg.src = media.thumbnail;
    }
    setHidden(dom.coverImg, false);
    setHidden(dom.coverFallback, true);
  } else if (playingMedia) {
    setHidden(dom.coverImg, true);
    setHidden(dom.coverFallback, false);
  } else {
    setHidden(dom.coverImg, true);
    setHidden(dom.coverFallback, true);
  }

  setHidden(dom.eqWrap, !playingMedia);
  setClass(dom.eqBars, 'is-playing', playingMedia);
  const eqColor = playingMedia && mediaAccentRgb ? `rgb(${mediaAccentRgb})` : '';
  if (eqColor !== dom.lastEqColor) {
    dom.lastEqColor = eqColor;
    if (eqColor) {
      dom.eqBars.style.setProperty('--eq-color', eqColor);
    } else {
      dom.eqBars.style.removeProperty('--eq-color');
    }
  }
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
  let batteryValue = tr('От сети (ПК)', 'AC Power (PC)');
  let batteryNote = tr('Батарея не обнаружена', 'No battery detected');
  if (!pill.show_battery) {
    batteryValue = tr('Скрыто', 'Hidden');
    batteryNote = tr('Отключено в пилюле', 'Disabled in pill');
  } else if (stats.battery?.present) {
    batteryValue = `${stats.battery.percent}%`;
    batteryNote = stats.battery.charging ? tr('Заряжается', 'Charging') : tr('От батареи', 'On battery');
  }

  const btCount = stats.bluetooth.length;
  const btValue = !pill.show_bluetooth
    ? tr('Скрыто', 'Hidden')
    : btCount > 0
      ? `${stats.bluetooth[0].percent}%`
      : tr('Нет данных', 'No data');
  const btNote = !pill.show_bluetooth
    ? tr('Отключено в пилюле', 'Disabled in pill')
    : btCount > 0
      ? escapeHtml(stats.bluetooth.map((d) => `${d.name} (${d.percent}%)`).join(', '))
      : tr('Нет подключённых устройств', 'No connected devices');

  const cpuValue =
    pill.show_cpu && stats.cpu_percent !== null ? `${stats.cpu_percent}%` : tr('Выкл', 'Off');
  const ramValue =
    pill.show_ram && stats.ram_percent !== null ? `${stats.ram_percent}%` : tr('Выкл', 'Off');
  const ramNote =
    pill.show_ram && stats.ram_used_gb !== null && stats.ram_total_gb !== null
      ? `${stats.ram_used_gb} / ${stats.ram_total_gb} ${tr('ГБ', 'GB')}`
      : tr('Опциональная метрика', 'Optional metric');

  const netValue =
    pill.show_network && stats.network
      ? `↓ ${formatFullSpeed(stats.network.down_bps)}`
      : tr('Выкл', 'Off');
  const netNote =
    pill.show_network && stats.network
      ? `↑ ${formatFullSpeed(stats.network.up_bps)}`
      : tr('Включите ниже для замера', 'Enable below to monitor');

  const toggles: Array<{ key: keyof Omit<PillWidgetsConfig, 'metrics_interval_ms' | 'currency_pair'>; label: string }> = [
    { key: 'show_battery', label: tr('Батарея', 'Battery') },
    { key: 'show_bluetooth', label: 'Bluetooth' },
    { key: 'show_cpu', label: 'CPU' },
    { key: 'show_ram', label: 'RAM' },
    { key: 'show_network', label: tr('Сеть', 'Network') },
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
          <h3 class="pill-tab-title">${tr('Системные метрики и настройка пилюли', 'System metrics & pill settings')}</h3>
          <p class="pill-tab-sub">${tr('Выбирайте, какие индикаторы показывать в свёрнутой пилюле. Выключенные метрики не опрашивают систему.', 'Choose which indicators appear in the collapsed pill. Disabled metrics do not poll the system.')}</p>
        </div>
      </div>

      <div class="stage-grid">
        <div class="stage-card">
          <div class="stage-card-title">${tr('Питание', 'Power')}</div>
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
          <div class="stage-card-title">${tr('Сеть', 'Network')}</div>
          <div class="stage-card-value">${netValue}</div>
          <div class="stage-card-note">${netNote}</div>
        </div>
      </div>

      <div class="pill-config-bar">
        <span class="pill-config-label">${tr('Показывать в пилюле:', 'Show in pill:')}</span>
        <div class="pill-config-toggles">${togglesHtml}</div>
      </div>

      <div class="pill-config-bar pill-hotkey-bar">
        <span class="pill-config-label">${tr('Хоткей области:', 'Region hotkey:')}</span>
        <div class="pill-hotkey-controls">
          <input
            type="text"
            id="screenshot-hotkey-input"
            class="pill-hotkey-input"
            value="${escapeHtml(screenshot.region_hotkey)}"
            readonly
            title="${tr('Кликните и нажмите сочетание клавиш (например Ctrl+Shift+S)', 'Click and press a key combination (e.g. Ctrl+Shift+S)')}"
          />
          <button type="button" class="pill-toggle-btn" data-hotkey-preset="Ctrl+Shift+S">Ctrl+Shift+S</button>
          <button type="button" class="pill-toggle-btn" data-hotkey-preset="Alt+Shift+S">Alt+Shift+S</button>
          <button type="button" class="pill-toggle-btn" data-hotkey-preset="Ctrl+Alt+S">Ctrl+Alt+S</button>
        </div>
      </div>
    </div>
  `;
}
