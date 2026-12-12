import { tr } from '../../core/i18n';
import type {
  AudioOutputInfo,
  CleanupStats,
  GpuStatusInfo,
  LocalPortInfo,
  PowerTimerStatus,
  ProcessInfo,
  TabWidgetInstance,
} from '../../core/types';
import { icons } from '../../ui/icons';
import { formatRecDuration } from '../stats';

export interface SystemWidgetsRuntime {
  processes: ProcessInfo[];
  procSortBy: 'cpu' | 'ram';
  confirmKillPid: number | null;
  powerStatus: PowerTimerStatus;
  powerSelectedMode: 'sleep' | 'shutdown' | 'reboot';
  powerCustomMins: string;
  cleanupStats: CleanupStats | null;
  cleanupBusy: 'bin' | 'temp' | 'scan' | null;
  audioOutputs: AudioOutputInfo[];
  gpuStatus: GpuStatusInfo | null;
  localPorts: LocalPortInfo[];
}

export function createInitialSystemWidgetsRuntime(): SystemWidgetsRuntime {
  return {
    processes: [],
    procSortBy: 'cpu',
    confirmKillPid: null,
    powerStatus: { active: false, mode: 'sleep', target_unix_ms: 0, total_sec: 0 },
    powerSelectedMode: 'sleep',
    powerCustomMins: '30',
    cleanupStats: null,
    cleanupBusy: null,
    audioOutputs: [],
    gpuStatus: null,
    localPorts: [],
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return `0 ${tr('МБ', 'MB')}`;
  const mb = bytes / (1024 * 1024);
  if (mb < 1) {
    return `${Math.max(1, Math.round(bytes / 1024))} ${tr('КБ', 'KB')}`;
  }
  if (mb < 1024) {
    return `${mb >= 100 ? Math.round(mb) : mb.toFixed(1)} ${tr('МБ', 'MB')}`;
  }
  return `${(mb / 1024).toFixed(2)} ${tr('ГБ', 'GB')}`;
}

export function formatPowerCountdown(targetUnixMs: number): string {
  const remSec = Math.max(0, Math.ceil((targetUnixMs - Date.now()) / 1000));
  if (remSec >= 3600) {
    const h = Math.floor(remSec / 3600);
    const m = Math.floor((remSec % 3600) / 60);
    const s = remSec % 60;
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return formatRecDuration(remSec);
}

// #23 Топ-5 процессов по CPU / RAM
export function renderTopProcessesWidget(
  widget: TabWidgetInstance,
  rt: SystemWidgetsRuntime,
): string {
  const heading = (widget.title || '').trim() || tr('Топ-5 процессов', 'Top 5 Processes');
  const rowsHtml =
    rt.processes.length > 0
      ? rt.processes
          .map((p) => {
            const confirming = rt.confirmKillPid === p.pid;
            const ramLabel =
              p.ram_mb >= 1024
                ? `${(p.ram_mb / 1024).toFixed(1)} ${tr('ГБ', 'GB')}`
                : `${Math.round(p.ram_mb)} ${tr('МБ', 'MB')}`;
            return `
              <div class="wg-proc-row">
                <span class="wg-proc-name" title="${escapeHtml(p.name)} (PID ${p.pid})">${escapeHtml(p.name)}</span>
                <span class="wg-proc-stat">${p.cpu_percent.toFixed(1)}%</span>
                <span class="wg-proc-stat is-ram">${ramLabel}</span>
                <button
                  type="button"
                  class="wg-kill-btn ${confirming ? 'is-confirm' : ''}"
                  data-wg-kill-pid="${p.pid}"
                  title="${confirming ? tr('Нажмите ещё раз для завершения процесса', 'Click again to terminate process') : `${tr('Завершить', 'Terminate')} ${escapeHtml(p.name)}`}"
                >${confirming ? tr('Точно?', 'Sure?') : '×'}</button>
              </div>
            `;
          })
          .join('')
      : `<div class="wg-muted">${tr('Сбор списка процессов…', 'Scanning processes…')}</div>`;

  return `
    <div class="wg-card wg-processes">
      <div class="wg-head">
        <span class="wg-head-title">${icons.activity(13)} ${escapeHtml(heading)}</span>
        <div class="wg-head-actions">
          <button
            type="button"
            class="wg-mini-pill ${rt.procSortBy === 'cpu' ? 'is-active' : ''}"
            data-wg-proc-sort="cpu"
          >CPU</button>
          <button
            type="button"
            class="wg-mini-pill ${rt.procSortBy === 'ram' ? 'is-active' : ''}"
            data-wg-proc-sort="ram"
          >RAM</button>
          <button type="button" class="wg-icon-btn" data-wg-proc-refresh="${escapeHtml(widget.id)}" title="${tr('Обновить', 'Refresh')}">${icons.refresh(11)}</button>
        </div>
      </div>
      <div class="wg-proc-list">${rowsHtml}</div>
    </div>
  `;
}

// #25 Таймер сна, выключения и перезагрузки ПК
export function renderPowerTimerWidget(
  widget: TabWidgetInstance,
  rt: SystemWidgetsRuntime,
): string {
  const heading = (widget.title || '').trim() || tr('Таймер ПК', 'PC Power Timer');
  const modeLabels: Record<string, string> = {
    sleep: tr('Сон', 'Sleep'),
    shutdown: tr('Выкл', 'Shutdown'),
    reboot: tr('Рестарт', 'Restart'),
  };

  if (rt.powerStatus.active) {
    const modeTitle =
      rt.powerStatus.mode === 'shutdown'
        ? tr('Выключение ПК', 'PC Shutdown')
        : rt.powerStatus.mode === 'reboot'
          ? tr('Перезагрузка ПК', 'PC Restart')
          : tr('Переход в сон', 'PC Sleep');
    return `
      <div class="wg-card wg-power is-armed">
        <div class="wg-head">
          <span class="wg-head-title">${icons.power(13)} ${escapeHtml(heading)}</span>
          <span class="wg-power-badge">${escapeHtml(modeTitle)}</span>
        </div>
        <div class="wg-power-armed-row">
          <span class="wg-power-clock" data-wg-power-clock="${escapeHtml(widget.id)}">${formatPowerCountdown(rt.powerStatus.target_unix_ms)}</span>
          <button type="button" class="wg-btn-sm is-danger" data-wg-power-cancel="${escapeHtml(widget.id)}">${tr('Отменить', 'Cancel')}</button>
        </div>
      </div>
    `;
  }

  return `
    <div class="wg-card wg-power">
      <div class="wg-head">
        <span class="wg-head-title">${icons.power(13)} ${escapeHtml(heading)}</span>
        <div class="wg-head-actions">
          {['sleep', 'shutdown', 'reboot']}
        </div>
      </div>
    </div>
  `.replace(
    "{['sleep', 'shutdown', 'reboot']}",
    (['sleep', 'shutdown', 'reboot'] as const)
      .map(
        (m) => `
          <button
            type="button"
            class="wg-mini-pill ${rt.powerSelectedMode === m ? 'is-active' : ''}"
            data-wg-power-mode="${m}"
          >${modeLabels[m]}</button>
        `,
      )
      .join(''),
  ).replace(
    '</div>\n  ',
    `</div>
      <div class="wg-power-controls">
        <button type="button" class="wg-chip-btn" data-wg-power-preset="${escapeHtml(widget.id)}:15">15${tr('м', 'm')}</button>
        <button type="button" class="wg-chip-btn" data-wg-power-preset="${escapeHtml(widget.id)}:30">30${tr('м', 'm')}</button>
        <button type="button" class="wg-chip-btn" data-wg-power-preset="${escapeHtml(widget.id)}:60">1${tr('ч', 'h')}</button>
        <div class="wg-power-custom">
          <input
            type="number"
            min="1"
            max="720"
            class="wg-num-input widget-focus-input"
            data-wg-power-mins="${escapeHtml(widget.id)}"
            value="${escapeHtml(rt.powerCustomMins)}"
            title="${tr('Минуты', 'Minutes')}"
          />
          <button type="button" class="wg-btn-sm" data-wg-power-start="${escapeHtml(widget.id)}">${tr('Пуск', 'Start')}</button>
        </div>
      </div>
    </div>
  `,
  );
}

// #26 Корзина и Temp-очистка
export function renderCleanupToolWidget(
  widget: TabWidgetInstance,
  rt: SystemWidgetsRuntime,
): string {
  const heading = (widget.title || '').trim() || tr('Очистка системы', 'System Cleanup');
  const st = rt.cleanupStats;
  const binText = st
    ? `${formatBytesCompact(st.recycle_bytes)} · ${st.recycle_items} ${tr('шт.', 'items')}`
    : rt.cleanupBusy === 'scan'
      ? tr('Подсчёт…', 'Scanning…')
      : '—';
  const tempText = st
    ? formatBytesCompact(st.temp_bytes)
    : rt.cleanupBusy === 'scan'
      ? tr('Подсчёт…', 'Scanning…')
      : '—';

  return `
    <div class="wg-card wg-cleanup">
      <div class="wg-head">
        <span class="wg-head-title">${icons.trash(13)} ${escapeHtml(heading)}</span>
        <button type="button" class="wg-icon-btn" data-wg-cleanup-refresh="${escapeHtml(widget.id)}" title="${tr('Пересчитать размер', 'Recalculate size')}">${icons.refresh(11)}</button>
      </div>
      <div class="wg-clean-rows">
        <div class="wg-clean-row">
          <div class="wg-clean-info">
            <span class="wg-clean-lbl">${tr('Корзина', 'Recycle Bin')}</span>
            <span class="wg-clean-val">${escapeHtml(binText)}</span>
          </div>
          <button
            type="button"
            class="wg-btn-sm"
            data-wg-empty-bin="${escapeHtml(widget.id)}"
            ${rt.cleanupBusy === 'bin' ? 'disabled' : ''}
          >${rt.cleanupBusy === 'bin' ? '…' : tr('Очистить', 'Empty')}</button>
        </div>
        <div class="wg-clean-row">
          <div class="wg-clean-info">
            <span class="wg-clean-lbl">Temp</span>
            <span class="wg-clean-val">${escapeHtml(tempText)}</span>
          </div>
          <button
            type="button"
            class="wg-btn-sm"
            data-wg-clean-temp="${escapeHtml(widget.id)}"
            ${rt.cleanupBusy === 'temp' ? 'disabled' : ''}
          >${rt.cleanupBusy === 'temp' ? '…' : tr('Очистить', 'Clean')}</button>
        </div>
      </div>
    </div>
  `;
}

// #27 Переключатель аудиовыхода
export function renderAudioOutputsWidget(
  widget: TabWidgetInstance,
  rt: SystemWidgetsRuntime,
): string {
  const heading = (widget.title || '').trim() || tr('Аудиовыход', 'Audio Output');
  const rowsHtml =
    rt.audioOutputs.length > 0
      ? rt.audioOutputs
          .map(
            (dev) => `
            <button
              type="button"
              class="wg-audio-out-row ${dev.is_default ? 'is-active' : ''}"
              data-wg-audio-set="${escapeHtml(dev.id)}"
              title="${escapeHtml(dev.name)}"
            >
              <span class="wg-audio-out-ico">${icons.volumeHigh(12)}</span>
              <span class="wg-audio-out-name">${escapeHtml(dev.name)}</span>
              ${dev.is_default ? `<span class="wg-audio-out-check">${icons.check(12)}</span>` : ''}
            </button>
          `,
          )
          .join('')
      : `<div class="wg-muted">${tr('Нет активных устройств вывода', 'No active output devices')}</div>`;

  return `
    <div class="wg-card wg-audio-outputs">
      <div class="wg-head">
        <span class="wg-head-title">${icons.headphones(13)} ${escapeHtml(heading)}</span>
        <button type="button" class="wg-icon-btn" data-wg-audio-refresh="${escapeHtml(widget.id)}" title="${tr('Обновить список', 'Refresh list')}">${icons.refresh(11)}</button>
      </div>
      <div class="wg-audio-out-list">${rowsHtml}</div>
    </div>
  `;
}

// #28 Статус GPU
export function renderGpuStatusWidget(
  widget: TabWidgetInstance,
  rt: SystemWidgetsRuntime,
): string {
  const heading = (widget.title || '').trim() || tr('Видеокарта GPU', 'GPU Status');
  const g = rt.gpuStatus;
  if (!g || !g.available) {
    return `
      <div class="wg-card wg-gpu">
        <div class="wg-head">
          <span class="wg-head-title">${icons.monitor(13)} ${escapeHtml(heading)}</span>
          <button type="button" class="wg-icon-btn" data-wg-gpu-refresh="${escapeHtml(widget.id)}" title="${tr('Обновить', 'Refresh')}">${icons.refresh(11)}</button>
        </div>
        <div class="wg-muted">${tr('Получение данных GPU…', 'Fetching GPU stats…')}</div>
      </div>
    `;
  }

  const loadPct = g.load_percent;
  const vramUsed = g.vram_used_mb;
  const vramTotal = g.vram_total_mb;
  const vramPct =
    vramUsed !== null && vramTotal && vramTotal > 0
      ? Math.min(100, Math.round((vramUsed / vramTotal) * 100))
      : 0;
  const gbUnit = tr('ГБ', 'GB');
  const vramText =
    vramUsed !== null && vramTotal
      ? `${(vramUsed / 1024).toFixed(1)}/${(vramTotal / 1024).toFixed(1)} ${gbUnit}`
      : vramTotal
        ? `${(vramTotal / 1024).toFixed(1)} ${gbUnit}`
        : '—';

  return `
    <div class="wg-card wg-gpu">
      <div class="wg-head">
        <span class="wg-head-title" title="${escapeHtml(g.name)}">${icons.monitor(13)} ${escapeHtml(g.name || heading)}</span>
        <div class="wg-head-actions">
          ${g.temp_c !== null ? `<span class="wg-gpu-temp">${g.temp_c}°C</span>` : ''}
          <button type="button" class="wg-icon-btn" data-wg-gpu-refresh="${escapeHtml(widget.id)}" title="${tr('Обновить', 'Refresh')}">${icons.refresh(11)}</button>
        </div>
      </div>
      <div class="wg-gpu-bars">
        <div class="wg-mon-row">
          <span class="wg-mon-lbl">GPU</span>
          <div class="wg-bar"><span class="wg-bar-fill is-cpu" style="width:${loadPct ?? 0}%"></span></div>
          <span class="wg-mon-val">${loadPct !== null ? `${loadPct}%` : '—'}</span>
        </div>
        <div class="wg-mon-row">
          <span class="wg-mon-lbl">VRAM</span>
          <div class="wg-bar"><span class="wg-bar-fill is-ram" style="width:${vramPct}%"></span></div>
          <span class="wg-mon-val is-wide">${escapeHtml(vramText)}</span>
        </div>
      </div>
    </div>
  `;
}

// #33 Локальные открытые порты (dev-серверы)
export function renderLocalPortsWidget(
  widget: TabWidgetInstance,
  rt: SystemWidgetsRuntime,
): string {
  const heading = (widget.title || '').trim() || tr('Локальные порты', 'Local Ports');
  const rowsHtml =
    rt.localPorts.length > 0
      ? rt.localPorts
          .map((item) => {
            const confirming = rt.confirmKillPid === item.pid;
            return `
              <div class="wg-port-row">
                <span class="wg-port-num">:${item.port}</span>
                <span class="wg-port-proc" title="${escapeHtml(item.process_name)} (PID ${item.pid})">${escapeHtml(item.process_name)}</span>
                <button
                  type="button"
                  class="wg-icon-btn"
                  data-wg-open-path="http://localhost:${item.port}"
                  title="${tr('Открыть', 'Open')} http://localhost:${item.port}"
                >${icons.externalLink(11)}</button>
                <button
                  type="button"
                  class="wg-kill-btn ${confirming ? 'is-confirm' : ''}"
                  data-wg-kill-pid="${item.pid}"
                  title="${confirming ? tr('Нажмите ещё раз, чтобы остановить процесс', 'Click again to stop process') : `${tr('Остановить', 'Stop')} ${escapeHtml(item.process_name)}`}"
                >${confirming ? tr('Точно?', 'Sure?') : '×'}</button>
              </div>
            `;
          })
          .join('')
      : `<div class="wg-muted">${tr('Нет открытых TCP-портов', 'No open TCP ports')}</div>`;

  return `
    <div class="wg-card wg-ports">
      <div class="wg-head">
        <span class="wg-head-title">${icons.network(13)} ${escapeHtml(heading)}</span>
        <div class="wg-head-actions">
          <span class="wg-head-val">${rt.localPorts.length}</span>
          <button type="button" class="wg-icon-btn" data-wg-ports-refresh="${escapeHtml(widget.id)}" title="${tr('Сканировать порты', 'Scan ports')}">${icons.refresh(11)}</button>
        </div>
      </div>
      <div class="wg-ports-list">${rowsHtml}</div>
    </div>
  `;
}
