import { tr } from '../../core/i18n';
import type {
  AudioSessionInfo,
  ControlSnapshot,
  MonitorBrightnessInfo,
  PcLoadSnapshot,
  RadioToggleInfo,
  VolumePayload,
} from '../../core/types';
import { icons } from '../../ui/icons';

export interface ControlUiState {
  snapshot: ControlSnapshot | null;
  loading: boolean;
  error: string | null;
  wifiBusy: boolean;
  btBusy: boolean;
  /** Идёт ли сейчас перетаскивание ползунка (чтобы живое обновление не сбивало ввод) */
  draggingSlider: boolean;
}

export function createInitialControlUiState(): ControlUiState {
  return {
    snapshot: null,
    loading: false,
    error: null,
    wifiBusy: false,
    btBusy: false,
    draggingSlider: false,
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatSpeed(bps: number): string {
  if (bps < 1024) return `${bps} ${tr('Б/с', 'B/s')}`;
  const kb = bps / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} ${tr('КБ/с', 'KB/s')}`;
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} ${tr('МБ/с', 'MB/s')}`;
}

export function formatUptime(sec: number): string {
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const dU = tr('д', 'd');
  const hU = tr('ч', 'h');
  const mU = tr('м', 'm');
  if (days > 0) return `${days}${dU} ${hours}${hU}`;
  if (hours > 0) return `${hours}${hU} ${mins}${mU}`;
  return `${mins}${mU}`;
}

function loadLevelClass(pct: number): string {
  if (pct >= 85) return 'is-high';
  if (pct >= 60) return 'is-mid';
  return 'is-low';
}

function volumeIcon(level: number, muted: boolean, size = 14): string {
  if (muted || level <= 0) return icons.volumeMute(size);
  if (level < 45) return icons.volumeLow(size);
  return icons.volumeHigh(size);
}

function renderRadioCard(
  kind: 'wifi' | 'bt',
  title: string,
  info: RadioToggleInfo,
  busy: boolean,
  settingsUri: string,
): string {
  const icon =
    kind === 'wifi'
      ? info.enabled
        ? icons.wifi(16)
        : icons.wifiOff(16)
      : info.enabled
        ? icons.bluetooth(16)
        : icons.bluetoothOff(16);

  const stateClass = !info.available
    ? 'is-unavailable'
    : info.enabled
      ? 'is-on'
      : 'is-off';

  return `
    <div class="ctrl-radio-card ${stateClass} ${busy ? 'is-busy' : ''}">
      <button
        type="button"
        class="ctrl-radio-main"
        data-ctrl-toggle="${kind}"
        ${!info.can_toggle || busy ? 'disabled' : ''}
        title="${info.can_toggle ? tr(`Переключить ${title}`, `Toggle ${title}`) : escapeHtml(info.status_text)}"
      >
        <span class="ctrl-radio-badge">${busy ? icons.loader(15) : icon}</span>
        <span class="ctrl-radio-text">
          <span class="ctrl-radio-title">${title}</span>
          <span class="ctrl-radio-sub">${escapeHtml(info.status_text)}</span>
        </span>
      </button>
      <button
        type="button"
        class="ctrl-mini-link"
        data-ctrl-settings="${settingsUri}"
        title="${tr(`Открыть параметры ${title} в Windows`, `Open Windows ${title} settings`)}"
      >
        ${icons.externalLink(11)}
      </button>
    </div>
  `;
}

function renderMonitorsSection(monitors: MonitorBrightnessInfo[]): string {
  if (monitors.length === 0) {
    return `
      <div class="ctrl-card ctrl-brightness-card">
        <div class="ctrl-card-head">
          <span class="ctrl-card-title">${icons.sun(13)} <span>${tr('Яркость мониторов', 'Display brightness')}</span></span>
          <button type="button" class="ctrl-head-btn" data-ctrl-settings="ms-settings:display" title="${tr('Параметры дисплея Windows', 'Windows Display settings')}">
            ${icons.externalLink(11)}
          </button>
        </div>
        <div class="ctrl-empty-inline">
          ${tr('Монитор не поддерживает программную яркость (DDC/CI / WMI)', 'Monitor does not support software brightness (DDC/CI / WMI)')}
        </div>
      </div>
    `;
  }

  const rows = monitors
    .map(
      (m) => `
      <div class="ctrl-slider-row">
        <div class="ctrl-slider-meta">
          <span class="ctrl-slider-name" title="${escapeHtml(m.name)}">${escapeHtml(m.name)}</span>
          <span class="ctrl-slider-val" data-ctrl-bright-val="${escapeHtml(m.id)}">${m.brightness}%</span>
        </div>
        <input
          type="range"
          class="ctrl-range ctrl-range-bright"
          min="0"
          max="100"
          value="${m.brightness}"
          style="--pct: ${m.brightness}%"
          data-ctrl-bright-id="${escapeHtml(m.id)}"
        />
      </div>
    `,
    )
    .join('');

  return `
    <div class="ctrl-card ctrl-brightness-card">
      <div class="ctrl-card-head">
        <span class="ctrl-card-title">${icons.sun(13)} <span>${tr('Яркость мониторов', 'Display brightness')}</span></span>
        <button type="button" class="ctrl-head-btn" data-ctrl-settings="ms-settings:display" title="${tr('Параметры дисплея Windows', 'Windows Display settings')}">
          ${icons.externalLink(11)}
        </button>
      </div>
      <div class="ctrl-brightness-list">
        ${rows}
      </div>
    </div>
  `;
}

export function renderPcLoadBody(load: PcLoadSnapshot): string {
  const cpuCls = loadLevelClass(load.cpu_percent);
  const ramCls = loadLevelClass(load.ram_percent);

  return `
    <div class="ctrl-load-grid">
      <div class="ctrl-metric-box">
        <div class="ctrl-metric-top">
          <span class="ctrl-metric-label">${icons.cpu(12)} CPU</span>
          <span class="ctrl-metric-val">${load.cpu_percent}%</span>
        </div>
        <div class="ctrl-bar"><span class="ctrl-bar-fill ${cpuCls}" style="width:${load.cpu_percent}%"></span></div>
      </div>
      <div class="ctrl-metric-box">
        <div class="ctrl-metric-top">
          <span class="ctrl-metric-label">${icons.ram(12)} RAM</span>
          <span class="ctrl-metric-val">${load.ram_percent}%</span>
        </div>
        <div class="ctrl-bar"><span class="ctrl-bar-fill ${ramCls}" style="width:${load.ram_percent}%"></span></div>
        <div class="ctrl-metric-sub">${load.ram_used_gb.toFixed(1)} / ${load.ram_total_gb.toFixed(1)} ${tr('ГБ', 'GB')}</div>
      </div>
      <div class="ctrl-metric-box ctrl-metric-wide">
        <div class="ctrl-metric-top">
          <span class="ctrl-metric-label">${icons.activity(12)} ${tr('Сеть', 'Network')}</span>
          <span class="ctrl-metric-sub">${tr('Аптайм', 'Uptime')} ${formatUptime(load.uptime_sec)}</span>
        </div>
        <div class="ctrl-net-inline">
          <span class="ctrl-net-down">${icons.arrowDown(11)} ${formatSpeed(load.net_down_bps)}</span>
          <span class="ctrl-net-up">${icons.arrowUp(11)} ${formatSpeed(load.net_up_bps)}</span>
        </div>
      </div>
    </div>
  `;
}

export function renderMixerSessionsList(sessions: AudioSessionInfo[]): string {
  if (sessions.length === 0) {
    return `
      <div class="ctrl-mixer-empty">
        ${tr('Нет активных программ со звуком', 'No active apps playing audio')}
      </div>
    `;
  }

  return sessions
    .map((s) => {
      const iconHtml = s.icon
        ? `<img class="ctrl-app-icon" src="${s.icon}" alt="" />`
        : `<span class="ctrl-app-icon-fallback">${s.is_system ? icons.settings(13) : icons.appFallback(13)}</span>`;

      const effectivePct = s.muted ? 0 : s.volume;

      return `
        <div class="ctrl-mixer-row ${s.is_active ? 'is-active' : ''} ${s.muted ? 'is-muted' : ''}" data-session-row="${escapeHtml(s.key)}">
          <div class="ctrl-app-info">
            <span class="ctrl-app-icon-wrap">
              ${iconHtml}
              ${s.is_active ? `<span class="ctrl-active-dot" title="${tr('Сейчас воспроизводит звук', 'Currently playing audio')}"></span>` : ''}
            </span>
            <span class="ctrl-app-name" title="${escapeHtml(s.name)}">${escapeHtml(s.name)}</span>
          </div>
          <div class="ctrl-app-controls">
            <button
              type="button"
              class="ctrl-mute-btn ${s.muted ? 'is-muted' : ''}"
              data-ctrl-app-mute="${escapeHtml(s.key)}"
              title="${s.muted ? tr('Включить звук', 'Unmute') : tr('Выключить звук', 'Mute')}"
            >
              ${volumeIcon(s.volume, s.muted, 13)}
            </button>
            <input
              type="range"
              class="ctrl-range ctrl-range-app"
              min="0"
              max="100"
              value="${s.volume}"
              style="--pct: ${effectivePct}%"
              data-ctrl-app-vol="${escapeHtml(s.key)}"
            />
            <span class="ctrl-vol-pct" data-ctrl-app-pct="${escapeHtml(s.key)}">${s.muted ? '0%' : `${s.volume}%`}</span>
          </div>
        </div>
      `;
    })
    .join('');
}

export function renderControlTab(ui: ControlUiState, liveMasterVolume: VolumePayload): string {
  if (!ui.snapshot) {
    return `
      <div class="tab-panel tab-control is-loading" data-tab="control">
        <div class="ctrl-loading-state">
          ${ui.error ? icons.alertTriangle(18) : icons.loader(18)}
          <span>${ui.error ? escapeHtml(ui.error) : tr('Загрузка системных модулей…', 'Loading system modules…')}</span>
          ${ui.error ? `<button type="button" class="ctrl-retry-btn" id="btn-ctrl-refresh">${tr('Повторить', 'Retry')}</button>` : ''}
        </div>
      </div>
    `;
  }

  const snap = ui.snapshot;
  const master = liveMasterVolume;
  const masterPct = master.muted ? 0 : master.level;

  return `
    <div class="tab-panel tab-control" data-tab="control">
      <div class="ctrl-left-col">
        <div class="ctrl-radios-row">
          ${renderRadioCard('wifi', 'Wi-Fi', snap.wifi, ui.wifiBusy, 'ms-settings:network-wifi')}
          ${renderRadioCard('bt', 'Bluetooth', snap.bluetooth, ui.btBusy, 'ms-settings:bluetooth')}
        </div>

        ${renderMonitorsSection(snap.monitors)}

        <div class="ctrl-card ctrl-load-card">
          <div class="ctrl-card-head">
            <span class="ctrl-card-title">${icons.activity(13)} <span>${tr('Нагрузка ПК', 'PC Load')}</span></span>
            <button type="button" class="ctrl-head-btn" id="btn-ctrl-refresh" title="${tr('Обновить все данные', 'Refresh all data')}">
              ${icons.refresh(11)}
            </button>
          </div>
          <div id="ctrl-load-body">
            ${renderPcLoadBody(snap.load)}
          </div>
        </div>
      </div>

      <div class="ctrl-right-col">
        <div class="ctrl-card ctrl-mixer-card">
          <div class="ctrl-card-head">
            <span class="ctrl-card-title">${icons.volumeHigh(13)} <span>${tr('Микшер громкости', 'Volume mixer')}</span></span>
            <div class="ctrl-head-actions">
              <button type="button" class="ctrl-head-btn" id="btn-ctrl-mixer-refresh" title="${tr('Обновить список программ', 'Refresh app list')}">
                ${icons.refresh(11)}
              </button>
              <button type="button" class="ctrl-head-btn" data-ctrl-settings="ms-settings:apps-volume" title="${tr('Микшер громкости Windows', 'Windows Volume mixer')}">
                ${icons.externalLink(11)}
              </button>
            </div>
          </div>

          <div class="ctrl-master-row ${master.muted ? 'is-muted' : ''}" id="ctrl-master-row">
            <div class="ctrl-master-label">
              <button
                type="button"
                class="ctrl-mute-btn ${master.muted ? 'is-muted' : ''}"
                id="btn-ctrl-master-mute"
                title="${master.muted ? tr('Включить общий звук', 'Unmute master volume') : tr('Выключить общий звук', 'Mute master volume')}"
              >
                ${volumeIcon(master.level, master.muted, 14)}
              </button>
              <span>${tr('Общая громкость', 'Master volume')}</span>
            </div>
            <div class="ctrl-master-slider-wrap">
              <input
                type="range"
                class="ctrl-range ctrl-range-master"
                id="ctrl-master-slider"
                min="0"
                max="100"
                value="${master.level}"
                style="--pct: ${masterPct}%"
              />
              <span class="ctrl-vol-pct" id="ctrl-master-pct">${master.muted ? '0%' : `${master.level}%`}</span>
            </div>
          </div>

          <div class="ctrl-mixer-divider"></div>

          <div class="ctrl-mixer-list" id="ctrl-mixer-list">
            ${renderMixerSessionsList(snap.sessions)}
          </div>
        </div>
      </div>
    </div>
  `;
}

/** Точечно обновляет блок «Общая громкость» во вкладке Управление без перерисовки DOM */
export function updateControlMasterVolumeDom(volume: VolumePayload, skipSlider = false): void {
  const row = document.getElementById('ctrl-master-row');
  const slider = document.getElementById('ctrl-master-slider') as HTMLInputElement | null;
  const pctEl = document.getElementById('ctrl-master-pct');
  const muteBtn = document.getElementById('btn-ctrl-master-mute');
  if (!row || !slider || !pctEl || !muteBtn) return;

  const pct = volume.muted ? 0 : volume.level;
  row.classList.toggle('is-muted', volume.muted);
  muteBtn.classList.toggle('is-muted', volume.muted);
  muteBtn.innerHTML = volumeIcon(volume.level, volume.muted, 14);
  if (!skipSlider && document.activeElement !== slider) {
    slider.value = String(volume.level);
    slider.style.setProperty('--pct', `${pct}%`);
  }
  pctEl.textContent = volume.muted ? '0%' : `${volume.level}%`;
}

/** Точечно обновляет блок нагрузки ПК и список аудиосессий без сброса скролла/перетаскивания */
export function patchControlLiveDom(
  load: PcLoadSnapshot,
  sessions: AudioSessionInfo[],
  skipMixerUpdate: boolean,
): void {
  const loadBody = document.getElementById('ctrl-load-body');
  if (loadBody) {
    loadBody.innerHTML = renderPcLoadBody(load);
  }

  if (skipMixerUpdate) return;
  const mixerList = document.getElementById('ctrl-mixer-list');
  if (!mixerList) return;

  // Если список ключей сессий не изменился — обновляем значения на месте, не пересоздавая DOM
  const existingRows = Array.from(mixerList.querySelectorAll<HTMLElement>('[data-session-row]'));
  const sameKeys =
    existingRows.length === sessions.length &&
    sessions.every((s, idx) => existingRows[idx]?.dataset.sessionRow === s.key);

  if (sameKeys && sessions.length > 0) {
    for (const s of sessions) {
      const row = existingRows.find((r) => r.dataset.sessionRow === s.key);
      if (!row) continue;
      row.classList.toggle('is-active', s.is_active);
      row.classList.toggle('is-muted', s.muted);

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
        muteBtn.innerHTML = volumeIcon(s.volume, s.muted, 13);
      }
    }
  } else {
    const prevScroll = mixerList.scrollTop;
    mixerList.innerHTML = renderMixerSessionsList(sessions);
    mixerList.scrollTop = prevScroll;
  }
}
