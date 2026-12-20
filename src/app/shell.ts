import { tr } from '../core/i18n';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../core/state-machine';
import type { AppConfig } from '../core/types';
import { icons } from '../ui/icons';

export interface IslandDom {
  bgPath: SVGPathElement;
  clipPath: SVGPathElement;
  pulsePath: SVGPathElement;
  skinTopGroup: SVGGElement;
  garlandGroup: SVGGElement;
  snowLayer: HTMLElement;
  surfaceEl: HTMLElement;
  idleView: HTMLElement;
  compactSlot: HTMLElement;
  notifSlot: HTMLElement;
  tabsList: HTMLElement;
  tabContent: HTMLElement;
  tabsClock: HTMLElement;
  tabsRecGroup: HTMLElement;
  tabsRecTimer: HTMLElement;
  recStopHeaderBtn: HTMLElement | null;
  recCancelHeaderBtn: HTMLElement | null;
  openAgentsBtn: HTMLElement | null;
  agentsHdrBadge: HTMLElement | null;
  openSettingsBtn: HTMLElement | null;
  collapseIslandBtn: HTMLElement | null;
}

/**
 * Создаёт SVG-слой формы (подложка + контур аудио-пульса + clipPath)
 * и поверхностный DOM-контейнер острова с верхней шапкой вкладок.
 */
export function mountIslandShell(app: HTMLElement, config: AppConfig): IslandDom {
  app.innerHTML = `
    <svg class="island-svg" id="island-svg" viewBox="0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}" aria-hidden="true">
      <defs>
        <clipPath id="island-clip">
          <path id="island-clip-path" d="" />
        </clipPath>
      </defs>
      <path id="island-bg-path" class="island-bg-path" d="" />
      <path id="island-pulse-path" class="island-pulse-path" d="" />
    </svg>

    <div class="island-viewport">
      <div class="island-surface" id="island-surface" data-state="idle">
        <div class="island-snow-layer" id="island-snow-layer" aria-hidden="true"></div>
        <div class="idle-view" id="idle-view"></div>
        <div class="compact-slot" id="compact-slot"></div>
        <div class="notif-slot" id="notif-slot"></div>

        <div class="expanded-view" id="expanded-view">
          <header class="tabs-bar">
            <nav class="tabs-list" id="tabs-list" role="tablist"></nav>
            <div class="tabs-bar-right">
              <div class="tabs-rec-group" id="tabs-rec-group" hidden>
                <button type="button" class="tabs-rec-stop-btn" id="btn-rec-stop-header" title="${tr('Остановить запись экрана и сохранить MP4', 'Stop screen recording and save MP4')}">
                  <span class="rec-live-dot"></span>
                  <span id="tabs-rec-timer">00:00</span>
                  <span class="tabs-rec-stop-sq"></span>
                </button>
                <button type="button" class="tabs-rec-cancel-btn" id="btn-rec-cancel-header" title="${tr('Отменить запись без сохранения', 'Cancel recording without saving')}">
                  ${icons.close(11)}
                </button>
              </div>
              <button type="button" class="tabs-bell-btn" id="btn-open-agents" title="${tr('ИИ-агенты (Antigravity и OpenCode)', 'AI Agents (Antigravity & OpenCode)')}">
                ${icons.bot(13)}
                <span class="agents-hdr-badge" id="agents-hdr-badge" hidden></span>
              </button>
              <button type="button" class="tabs-bell-btn" id="btn-open-settings" title="${tr('Настройки Win Island', 'Win Island Settings')}">
                ${icons.settings(13)}
              </button>
              <button type="button" class="tabs-bell-btn" id="btn-collapse-island" title="${tr('Свернуть остров', 'Collapse island')}" ${config.expand_mode === 'click' ? '' : 'hidden'}>
                ${icons.close(12)}
              </button>
              <div class="tabs-status-pill" id="tabs-clock">--:--</div>
            </div>
          </header>
          <main class="tab-content" id="tab-content"></main>
        </div>
      </div>
    </div>

    <svg class="island-garland-svg" viewBox="0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}" aria-hidden="true">
      <g id="island-skin-top" class="island-skin-top"></g>
      <g id="island-garland" class="island-garland"></g>
    </svg>
  `;

  return {
    bgPath: document.getElementById('island-bg-path') as unknown as SVGPathElement,
    clipPath: document.getElementById('island-clip-path') as unknown as SVGPathElement,
    pulsePath: document.getElementById('island-pulse-path') as unknown as SVGPathElement,
    skinTopGroup: document.getElementById('island-skin-top') as unknown as SVGGElement,
    garlandGroup: document.getElementById('island-garland') as unknown as SVGGElement,
    snowLayer: document.getElementById('island-snow-layer') as HTMLElement,
    surfaceEl: document.getElementById('island-surface') as HTMLElement,
    idleView: document.getElementById('idle-view') as HTMLElement,
    compactSlot: document.getElementById('compact-slot') as HTMLElement,
    notifSlot: document.getElementById('notif-slot') as HTMLElement,
    tabsList: document.getElementById('tabs-list') as HTMLElement,
    tabContent: document.getElementById('tab-content') as HTMLElement,
    tabsClock: document.getElementById('tabs-clock') as HTMLElement,
    tabsRecGroup: document.getElementById('tabs-rec-group') as HTMLElement,
    tabsRecTimer: document.getElementById('tabs-rec-timer') as HTMLElement,
    recStopHeaderBtn: document.getElementById('btn-rec-stop-header'),
    recCancelHeaderBtn: document.getElementById('btn-rec-cancel-header'),
    openAgentsBtn: document.getElementById('btn-open-agents'),
    agentsHdrBadge: document.getElementById('agents-hdr-badge'),
    openSettingsBtn: document.getElementById('btn-open-settings'),
    collapseIslandBtn: document.getElementById('btn-collapse-island'),
  };
}
