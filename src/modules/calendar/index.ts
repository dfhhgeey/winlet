import { tr } from '../../core/i18n';
import type { ChatStatusPayload } from '../../core/types';
import { icons } from '../../ui/icons';

export const DEFAULT_CALENDAR_URL = 'https://calendar.google.com/calendar/u/0/r';

export type CalendarViewId = 'today' | 'day' | 'week' | 'month' | 'agenda';

export function buildGoogleCalendarViewUrl(view: CalendarViewId): string {
  switch (view) {
    case 'day':
      return `${DEFAULT_CALENDAR_URL}/day`;
    case 'week':
      return `${DEFAULT_CALENDAR_URL}/week`;
    case 'month':
      return `${DEFAULT_CALENDAR_URL}/month`;
    case 'agenda':
      return `${DEFAULT_CALENDAR_URL}/agenda`;
    case 'today':
    default:
      return DEFAULT_CALENDAR_URL;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isGoogleCalendarUrl(url: string): boolean {
  return url.toLowerCase().includes('calendar.google.com');
}

function getCalendarDisplayTitle(url: string): string {
  if (isGoogleCalendarUrl(url)) return 'Google Calendar';
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return tr('Календарь', 'Calendar');
  }
}

function detectActiveView(currentUrl: string | null | undefined): CalendarViewId {
  const lower = (currentUrl || '').toLowerCase();
  if (lower.includes('/r/day')) return 'day';
  if (lower.includes('/r/week')) return 'week';
  if (lower.includes('/r/month')) return 'month';
  if (lower.includes('/r/agenda')) return 'agenda';
  return 'today';
}

// Отрисовывает встроенную вкладку «Календарь» (ленивый WebView2 с общим профилем Google)
export function renderCalendarTab(
  calendarUrl: string,
  status?: ChatStatusPayload,
): string {
  const effectiveUrl = (calendarUrl || DEFAULT_CALENDAR_URL).trim() || DEFAULT_CALENDAR_URL;
  const isGoogle = isGoogleCalendarUrl(effectiveUrl);
  const title = getCalendarDisplayTitle(effectiveUrl);
  const activeView = detectActiveView(status?.current_url || effectiveUrl);

  const dotClass =
    status?.status === 'ready'
      ? 'is-ready'
      : status?.status === 'loading'
        ? 'is-loading'
        : status?.status === 'error'
          ? 'is-error'
          : '';

  const viewsHtml = isGoogle
    ? `
      <div class="cal-view-pills">
        ${[
          { id: 'today', label: tr('Сегодня', 'Today') },
          { id: 'day', label: tr('День', 'Day') },
          { id: 'week', label: tr('Неделя', 'Week') },
          { id: 'month', label: tr('Месяц', 'Month') },
          { id: 'agenda', label: tr('Список', 'Schedule') },
        ]
          .map(
            (v) => `
            <button
              type="button"
              class="cal-view-btn ${activeView === v.id ? 'is-active' : ''}"
              data-cal-view="${v.id}"
            >${v.label}</button>
          `,
          )
          .join('')}
      </div>
    `
    : '';

  const st = status?.status || 'idle';
  let hostOverlayHtml = '';
  if (st === 'error') {
    hostOverlayHtml = `
      <div class="chat-host-state is-error">
        <div class="chat-host-icon">${icons.alertTriangle(22)}</div>
        <div class="chat-host-title">${tr('Не удалось открыть', 'Failed to open')} ${escapeHtml(title)}</div>
        <div class="chat-host-desc">${escapeHtml(
          status?.message ||
            tr(
              'Нет подключения к сети или сайт недоступен. Проверьте интернет/VPN.',
              'No network connection or site unavailable. Check your internet/VPN.',
            ),
        )}</div>
        <div class="chat-host-actions">
          <button type="button" class="chat-host-btn is-primary" id="btn-cal-retry">
            ${icons.refresh(13)}<span>${tr('Повторить', 'Retry')}</span>
          </button>
          <button type="button" class="chat-host-btn" id="btn-cal-open-ext-err">
            ${icons.externalLink(13)}<span>${tr('Открыть в браузере', 'Open in browser')}</span>
          </button>
        </div>
      </div>
    `;
  } else if (st !== 'ready') {
    hostOverlayHtml = `
      <div class="chat-host-state is-loading">
        <div class="chat-host-icon">${icons.loader(20)}</div>
        <div class="chat-host-title">${tr('Загрузка', 'Loading')} ${escapeHtml(title)}…</div>
        <div class="chat-host-desc">${tr(
          'Сессия Google сохраняется автоматически между запусками.',
          'Your Google sign-in persists automatically across restarts.',
        )}</div>
      </div>
    `;
  }

  return `
    <div class="tab-panel tab-chat tab-calendar" data-tab="calendar">
      <div class="chat-toolbar cal-toolbar">
        <div class="cal-title-badge" title="${escapeHtml(effectiveUrl)}">
          ${dotClass ? `<span class="chat-subtab-dot ${dotClass}"></span>` : ''}
          ${icons.calendar(12)}
          <span>${escapeHtml(title)}</span>
        </div>
        ${viewsHtml}
        <div class="chat-toolbar-right">
          <button
            type="button"
            class="chat-tool-icon-btn"
            id="btn-cal-reload"
            title="${tr('Обновить календарь', 'Refresh calendar')}"
          >${icons.refresh(13)}</button>
          <button
            type="button"
            class="chat-tool-icon-btn"
            id="btn-cal-open-ext"
            title="${tr('Открыть в браузере', 'Open in browser')}"
          >${icons.externalLink(13)}</button>
        </div>
      </div>
      <div id="calendar-webview-host" class="chat-webview-host">
        ${hostOverlayHtml}
      </div>
    </div>
  `;
}
