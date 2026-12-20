import './settings.css';
import { getLang, setLang, tr } from '../core/i18n';
import {
  getPillSkins,
  getSkinColorPresets,
  hexToRgb,
  normalizePillSkin,
  normalizeSkinColor,
  parseColorInputToHex,
  renderSkinAvatarSvg,
  rgbToHex,
} from '../core/skins';
import {
  checkForUpdates,
  DEFAULT_TABS_CONFIG,
  geminiListModels,
  getConfig,
  getIslandHidden,
  getNotesData,
  getShortcuts,
  getStorageInfo,
  getUpdateState,
  installAvailableUpdate,
  listMonitors,
  listenConfigUpdated,
  listenShortcutsUpdated,
  listenUpdateAvailable,
  listenUpdateStatus,
  listenVisibilityChanged,
  openDataDir,
  openExternalTarget,
  pickAndAddShortcut,
  pickCustomShortcutEntry,
  recenterIsland,
  removeShortcut,
  searchWeatherCities,
  toggleIslandVisible,
  updateChatConfig,
  updateClipboardConfig,
  updateGeneralSettings,
  updatePillConfig,
  updateTabsConfig,
  updateWeatherConfig,
} from '../core/ipc';
import type {
  AppConfig,
  AppShortcut,
  CitySearchResult,
  CustomTabConfig,
  GeminiModelInfo,
  MonitorEntry,
  NotesData,
  StorageInfo,
  UpdateInfoPayload,
  PillWidgetsConfig,
  TabsConfig,
  TabWidgetInstance,
  TabWidgetKind,
} from '../core/types';
import { getActionTileCatalog, type ActionTileId } from '../modules/launcher';
import { getWidgetCatalog } from '../modules/widgets';
import {
  canAddWidgetToGrid,
  canResizeWidgetInGrid,
  getDefaultWidgetDimensions,
  getWidgetCols,
  getWidgetRows,
  simulateWidgetGrid,
  WIDGET_GRID_TOTAL_CELLS,
} from '../modules/widgets/grid';
import { icons } from '../ui/icons';
import { getCustomTabIcons, getCustomTabIconSvg, getTabs } from '../ui/tabs';

type SectionId =
  | 'general'
  | 'builder'
  | 'appearance'
  | 'pill'
  | 'weather'
  | 'apps'
  | 'clipboard'
  | 'hotkeys';

function getSections(): Array<{ id: SectionId; label: string; icon: string }> {
  return [
    { id: 'general', label: tr('Общие', 'General'), icon: icons.settings(15) },
    { id: 'builder', label: tr('Конструктор Вкладок', 'Tab Builder'), icon: icons.sliders(15) },
    { id: 'appearance', label: tr('Оформление', 'Appearance'), icon: icons.sparkles(15) },
    { id: 'pill', label: tr('Пилюля', 'Pill'), icon: icons.activity(15) },
    { id: 'weather', label: tr('Погода', 'Weather'), icon: icons.weather(15) },
    { id: 'apps', label: tr('Ярлыки и Чат', 'Apps & Chat'), icon: icons.chat(15) },
    { id: 'clipboard', label: tr('Буфер обмена', 'Clipboard'), icon: icons.clipboard(15) },
    { id: 'hotkeys', label: tr('Хоткеи', 'Hotkeys'), icon: icons.terminal(15) },
  ];
}

function getThemes() {
  return [
    { id: 'obsidian', label: tr('Обсидиан', 'Obsidian'), preview: 'rgba(11, 12, 17, 0.98)' },
    { id: 'midnight', label: tr('Полуночный', 'Midnight'), preview: 'linear-gradient(135deg, #0d1628, #101b32)' },
    { id: 'graphite', label: tr('Графит', 'Graphite'), preview: 'linear-gradient(135deg, #1b1d24, #252833)' },
    { id: 'oled', label: tr('OLED Чёрный', 'OLED Black'), preview: '#000000' },
  ];
}

const ACCENT_PRESETS = [
  '#60a5fa',
  '#818cf8',
  '#a78bfa',
  '#f472b6',
  '#fb7185',
  '#f59e0b',
  '#34d399',
  '#22d3ee',
];

const DEFAULT_CHAT_PROVIDERS = [
  { id: 'chatgpt', name: 'ChatGPT', url: 'https://chatgpt.com/' },
  { id: 'gemini', name: 'Gemini', url: 'https://gemini.google.com/app' },
  { id: 'deepseek', name: 'DeepSeek', url: 'https://chat.deepseek.com/' },
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function captureHotkeyFromEvent(event: KeyboardEvent): string | null {
  const ignored = ['Control', 'Shift', 'Alt', 'Meta'];
  if (ignored.includes(event.key)) return null;

  const parts: string[] = [];
  if (event.ctrlKey) parts.push('Ctrl');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');

  let keyName = '';
  if (event.code.startsWith('Key')) {
    keyName = event.code.slice(3).toUpperCase();
  } else if (event.code.startsWith('Digit')) {
    keyName = event.code.slice(5);
  } else if (/^F([1-9]|1[0-2])$/.test(event.key)) {
    keyName = event.key.toUpperCase();
  } else if (event.code === 'Space') {
    keyName = 'Space';
  } else if (event.key === 'PrintScreen') {
    keyName = 'PrintScreen';
  }
  if (!keyName) return null;

  parts.push(keyName);
  return parts.join('+');
}

// Запускает отдельное окно настроек Win Island
export async function bootstrapSettingsWindow(): Promise<void> {
  document.documentElement.classList.add('is-settings-window');
  const app = document.getElementById('app');
  if (!app) return;

  let config: AppConfig = await getConfig();
  setLang(config.language);
  let shortcuts: AppShortcut[] = await getShortcuts();
  let monitors: MonitorEntry[] = await listMonitors();
  let notesData: NotesData = await getNotesData().catch(() => ({ folders: [], notes: [] }));
  let islandHidden = await getIslandHidden();
  const storageInfo: StorageInfo = await getStorageInfo().catch(() => ({
    path: '%APPDATA%\\win-island',
    portable: false,
  }));
  let updateInfo: UpdateInfoPayload = await getUpdateState().catch(() => ({
    status: 'idle',
    current_version: '—',
    latest_version: null,
    release_url: 'https://github.com/dfhhgeey/winlet/releases',
    release_notes: null,
    asset_name: null,
    download_url: null,
    is_portable: storageInfo.portable,
    message: null,
    checked_at_sec: 0,
  }));
  let checkingUpdates = false;
  let activeSection: SectionId = 'general';
  let builderTargetTab = 'home';
  let builderNewTabIcon = 'sparkles';
  let builderNewTabName = '';
  let geminiKeyVisible = false;
  let geminiModelsList: GeminiModelInfo[] = [];
  let geminiModelsBusy = false;
  let cityQuery = '';
  let cityResults: CitySearchResult[] = [];
  let citySearchTimer: number | null = null;
  let toastTimer: number | null = null;

  const applyAccent = (): void => {
    document.documentElement.style.setProperty('--st-accent', config.accent_color || '#60a5fa');
  };
  applyAccent();

  const showToast = (msg: string, isError = false): void => {
    const el = document.getElementById('settings-toast');
    if (!el) return;
    el.textContent = msg;
    el.className = `settings-toast is-visible ${isError ? 'is-error' : ''}`;
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastTimer = null;
      el.classList.remove('is-visible');
    }, 2400);
  };

  const renderSection = (): string => {
    const pos = config.island_position || { anchor: 'center', offset_x: 0, offset_y: 0 };
    const getTabsCfg = (): TabsConfig => ({
      order: config.tabs?.order?.length ? [...config.tabs.order] : [...DEFAULT_TABS_CONFIG.order],
      hidden_tabs: [...(config.tabs?.hidden_tabs || [])],
      home_widgets: Array.isArray(config.tabs?.home_widgets)
        ? config.tabs!.home_widgets.map((w) => ({ ...w, settings: { ...(w.settings || {}) } }))
        : DEFAULT_TABS_CONFIG.home_widgets.map((w) => ({ ...w, settings: { ...(w.settings || {}) } })),
      custom_tabs: (config.tabs?.custom_tabs || []).map((ct) => ({
        ...ct,
        widgets: (ct.widgets || []).map((w) => ({ ...w, settings: { ...(w.settings || {}) } })),
      })),
    });

    switch (activeSection) {
      case 'general':
        return `
          <h2 class="settings-page-title">${tr('Общие настройки', 'General Settings')}</h2>
          <p class="settings-page-sub">${tr('Язык, автозапуск, видимость острова и положение на экране.', 'Language, autostart, island visibility, and screen position.')}</p>

          <div class="settings-card">
            <div class="settings-card-title">${tr('Система', 'System')}</div>
            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Язык интерфейса', 'Interface language')}</div>
                <div class="settings-row-desc">${tr('Мгновенно переключает интерфейс, трей и уведомления между русским и английским.', 'Instantly switches the UI, system tray, and notifications between Russian and English.')}</div>
              </div>
              <div class="st-presets" style="margin-top:0">
                <button
                  type="button"
                  class="st-preset-btn ${getLang() === 'ru' ? 'is-active' : ''}"
                  data-st-lang="ru"
                >Русский</button>
                <button
                  type="button"
                  class="st-preset-btn ${getLang() === 'en' ? 'is-active' : ''}"
                  data-st-lang="en"
                >English</button>
              </div>
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Запускать вместе с Windows', 'Launch on Windows startup')}</div>
                <div class="settings-row-desc">${tr('Добавляет Win Island в автозагрузку текущего пользователя (HKCU\\...\\Run).', 'Adds Win Island to current-user Windows autostart (HKCU\\...\\Run).')}</div>
              </div>
              <button
                type="button"
                id="btn-st-autostart"
                class="st-switch ${config.autostart ? 'is-on' : ''}"
                aria-pressed="${config.autostart}"
              ></button>
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Видимость острова', 'Island visibility')}</div>
                <div class="settings-row-desc">${tr('Также можно переключать из трея или хоткеем', 'Can also be toggled from the tray icon or hotkey')} ${escapeHtml(config.toggle_island_hotkey)}.</div>
              </div>
              <button type="button" id="btn-st-toggle-vis" class="st-btn">
                ${islandHidden ? tr('Показать остров', 'Show island') : tr('Скрыть остров', 'Hide island')}
              </button>
            </div>
          </div>

          <div class="settings-card">
            <div class="settings-card-title">${tr('Положение и поведение острова', 'Island position & behavior')}</div>
            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Режим раскрытия', 'Expand mode')}</div>
                <div class="settings-row-desc">${tr('Позволяет отключить случайное раскрытие при наведении и открывать остров только кликом.', 'Prevents accidental hover expansion and opens the island only on left-click.')}</div>
              </div>
              <div class="st-presets" style="margin-top:0">
                <button
                  type="button"
                  class="st-preset-btn ${(config.expand_mode || 'hover') !== 'click' ? 'is-active' : ''}"
                  data-st-expand-mode="hover"
                >${tr('При наведении', 'On hover')}</button>
                <button
                  type="button"
                  class="st-preset-btn ${config.expand_mode === 'click' ? 'is-active' : ''}"
                  data-st-expand-mode="click"
                >${tr('По клику ЛКМ', 'On left-click')}</button>
              </div>
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Плавающий режим', 'Floating mode')}</div>
                <div class="settings-row-desc">${tr('Свободно перетаскивайте остров мышкой в любую точку экрана. У нижней кромки панель раскроется вверх.', 'Freely drag the island anywhere on screen with your mouse. Near the bottom edge, the panel expands upward.')}</div>
              </div>
              <button
                type="button"
                id="btn-st-floating"
                class="st-switch ${pos.floating ? 'is-on' : ''}"
                aria-pressed="${Boolean(pos.floating)}"
              ></button>
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Когда показывать остров', 'When to show island')}</div>
                <div class="settings-row-desc">${tr('Скрывает остров поверх развёрнутых окон (например, браузера на весь экран), но оставляет на рабочем столе и с обычными окнами.', 'Hides the island over maximized/fullscreen apps (such as a full-window browser) while keeping it visible on the desktop and windowed apps.')}</div>
              </div>
              <div class="st-presets" style="margin-top:0">
                ${[
                  { id: 'always', label: tr('Всегда', 'Always') },
                  { id: 'hide_maximized', label: tr('Без развёрнутых окон', 'Hide on maximized') },
                  { id: 'desktop_only', label: tr('Только рабочий стол', 'Desktop only') },
                ]
                  .map(
                    (vm) => `
                    <button
                      type="button"
                      class="st-preset-btn ${(config.visibility_mode || 'always') === vm.id ? 'is-active' : ''}"
                      data-st-vis-mode="${vm.id}"
                    >${vm.label}</button>
                  `,
                  )
                  .join('')}
              </div>
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Привязка по горизонтали', 'Horizontal anchor')}</div>
                <div class="settings-row-desc">${tr('Выравнивает пилюлю и направление раскрытия панели.', 'Aligns the pill and panel expansion direction.')}</div>
              </div>
              <div class="st-presets" style="margin-top:0">
                ${[
                  { id: 'left', label: tr('Слева', 'Left') },
                  { id: 'center', label: tr('По центру', 'Center') },
                  { id: 'right', label: tr('Справа', 'Right') },
                ]
                  .map(
                    (a) => `
                    <button
                      type="button"
                      class="st-preset-btn ${(pos.anchor || 'center') === a.id ? 'is-active' : ''}"
                      data-st-pos-anchor="${a.id}"
                    >${a.label}</button>
                  `,
                  )
                  .join('')}
              </div>
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Смещение по горизонтали (X)', 'Horizontal offset (X)')}</div>
                <div class="settings-row-desc">${tr('Сдвиг влево или вправо в пределах экрана.', 'Shifts the island left or right within the screen.')}</div>
              </div>
              <div class="st-slider-group">
                <input type="range" id="sl-pos-offset-x" class="st-slider" min="-500" max="500" step="10" value="${pos.offset_x}" />
                <span class="st-slider-val" id="val-pos-offset-x">${pos.offset_x > 0 ? `+${pos.offset_x}` : pos.offset_x} px</span>
              </div>
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Отступ от верхнего края (Y)', 'Top edge margin (Y)')}</div>
                <div class="settings-row-desc">${tr('Удобно, если нужно сдвинуть остров чуть ниже.', 'Useful if you want the island placed slightly lower.')}</div>
              </div>
              <div class="st-slider-group">
                <input type="range" id="sl-pos-offset-y" class="st-slider" min="0" max="200" step="4" value="${pos.offset_y}" />
                <span class="st-slider-val" id="val-pos-offset-y">${pos.offset_y} px</span>
              </div>
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Выравнивание и сброс', 'Alignment & reset')}</div>
                <div class="settings-row-desc">${tr('Остров сам пересчитывает позицию при смене DPI или подключении мониторов.', 'The island automatically recalculates position on DPI or monitor changes.')}</div>
              </div>
              <div class="st-presets" style="margin-top:0">
                <button type="button" id="btn-st-recenter" class="st-btn">${tr('Пересчитать', 'Recenter')}</button>
                <button type="button" id="btn-st-pos-reset" class="st-btn">${tr('По центру (0, 0)', 'Center (0, 0)')}</button>
              </div>
            </div>
          </div>

          <div class="settings-card">
            <div class="settings-card-title">${tr('Монитор и масштабирование DPI', 'Display & DPI scaling')}</div>
            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Экран для острова', 'Target display')}</div>
                <div class="settings-row-desc">${tr('Если выбранный монитор отключить, остров автоматически вернётся на основной.', 'If the selected display disconnects, the island falls back to primary.')}</div>
              </div>
              <button type="button" id="btn-st-refresh-monitors" class="st-btn">${tr('Обновить', 'Refresh')}</button>
            </div>
            <div class="st-presets" style="margin-top:0">
              <button
                type="button"
                class="st-preset-btn ${!config.preferred_monitor || config.preferred_monitor === 'primary' ? 'is-active' : ''}"
                data-st-monitor=""
              >${tr('Основной (авто)', 'Primary (auto)')}</button>
              ${monitors
                .map(
                  (m) => `
                    <button
                      type="button"
                      class="st-preset-btn ${config.preferred_monitor === m.id ? 'is-active' : ''}"
                      data-st-monitor="${escapeHtml(m.id)}"
                    >${escapeHtml(m.name)}</button>
                  `,
                )
                .join('')}
            </div>
          </div>

          <div class="settings-card">
            <div class="settings-card-title">${tr('Обновления', 'Updates')}</div>
            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">
                  Winlet v${escapeHtml(updateInfo.current_version)}
                  ${
                    updateInfo.status === 'available' && updateInfo.latest_version
                      ? `<span class="st-badge" style="margin-left:6px;padding:1px 7px;border-radius:999px;font-size:10px;font-weight:600;background:rgba(16,185,129,0.2);color:#6ee7b7;">${tr('Новое', 'New')}: ${escapeHtml(updateInfo.latest_version)}</span>`
                      : updateInfo.status === 'up_to_date'
                        ? `<span class="st-badge" style="margin-left:6px;padding:1px 7px;border-radius:999px;font-size:10px;font-weight:600;background:rgba(96,165,250,0.16);color:#93c5fd;">${tr('Актуальная', 'Up to date')}</span>`
                        : ''
                  }
                </div>
                <div class="settings-row-desc">${escapeHtml(
                  checkingUpdates
                    ? tr('Проверка релизов на GitHub…', 'Checking GitHub Releases…')
                    : updateInfo.status === 'downloading'
                      ? updateInfo.message || tr('Скачивание обновления…', 'Downloading update…')
                      : updateInfo.status === 'available' && updateInfo.latest_version
                        ? updateInfo.message ||
                          tr(
                            `Доступна новая версия ${updateInfo.latest_version} (${updateInfo.is_portable ? 'portable ZIP' : 'NSIS'}).`,
                            `New version ${updateInfo.latest_version} is available (${updateInfo.is_portable ? 'portable ZIP' : 'NSIS'}).`,
                          )
                        : updateInfo.status === 'error'
                          ? updateInfo.message || tr('Не удалось проверить обновления.', 'Failed to check for updates.')
                          : updateInfo.status === 'up_to_date'
                            ? tr('У вас установлена последняя версия из GitHub Releases.', 'You have the latest version from GitHub Releases.')
                            : tr('Автопроверка выполняется при запуске и раз в сутки без нагрузки в фоне.', 'Auto-checks on startup and once a day with ~0% idle overhead.'),
                )}</div>
              </div>
              <div class="st-presets" style="margin-top:0">
                ${
                  updateInfo.status === 'available' || updateInfo.status === 'downloading'
                    ? `
                      <button
                        type="button"
                        id="btn-st-install-update"
                        class="st-btn is-primary"
                        ${updateInfo.status === 'downloading' ? 'disabled' : ''}
                      >${
                        updateInfo.status === 'downloading'
                          ? tr('Скачивание…', 'Downloading…')
                          : tr(`Обновить до ${updateInfo.latest_version || ''}`, `Update to ${updateInfo.latest_version || ''}`)
                      }</button>
                      <button type="button" id="btn-st-open-release" class="st-btn">${tr('Релиз', 'Release')}</button>
                    `
                    : ''
                }
                <button
                  type="button"
                  id="btn-st-check-updates"
                  class="st-btn"
                  ${checkingUpdates || updateInfo.status === 'downloading' ? 'disabled' : ''}
                >${checkingUpdates ? tr('Проверка…', 'Checking…') : tr('Проверить обновления', 'Check for updates')}</button>
              </div>
            </div>
          </div>

          <div class="settings-card">
            <div class="settings-card-title">${tr('О конфигурации', 'Configuration')}</div>
            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">
                  ${tr('Папка данных', 'Data folder')}
                  <span class="st-badge" style="margin-left:6px;padding:1px 7px;border-radius:999px;font-size:10px;font-weight:600;background:${storageInfo.portable ? 'rgba(16,185,129,0.2)' : 'rgba(96,165,250,0.16)'};color:${storageInfo.portable ? '#6ee7b7' : '#93c5fd'};">${storageInfo.portable ? 'Portable' : 'AppData'}</span>
                </div>
                <div class="settings-row-desc" style="word-break:break-all">${escapeHtml(storageInfo.path)}</div>
                <div class="settings-row-desc" style="margin-top:4px">${tr(
                  'Для portable-режима создайте файл portable.txt или папку data рядом с win-island.exe.',
                  'For portable mode, create portable.txt or a data folder next to win-island.exe.',
                )}</div>
              </div>
              <button type="button" id="btn-st-open-data-dir" class="st-btn">${tr('Открыть папку', 'Open folder')}</button>
            </div>
          </div>
        `;

      case 'builder': {
        const tabsCfg = getTabsCfg();
        const customIcons = getCustomTabIcons();
        const tabMetaMap = new Map<string, { id: string; label: string; icon: string; isCustom: boolean }>();
        for (const t of getTabs()) {
          tabMetaMap.set(t.id, { id: t.id, label: t.label, icon: t.icon, isCustom: false });
        }
        for (const ct of tabsCfg.custom_tabs) {
          tabMetaMap.set(ct.id, {
            id: ct.id,
            label: ct.label,
            icon: getCustomTabIconSvg(ct.icon, 12),
            isCustom: true,
          });
        }
        const orderedEntries = tabsCfg.order
          .filter((id) => tabMetaMap.has(id))
          .map((id) => tabMetaMap.get(id)!);
        for (const entry of tabMetaMap.values()) {
          if (!orderedEntries.some((o) => o.id === entry.id)) {
            orderedEntries.push(entry);
          }
        }
        const hiddenSet = new Set(tabsCfg.hidden_tabs);
        const visibleCount = orderedEntries.filter((e) => !hiddenSet.has(e.id)).length;

        const editableTabs: Array<{ id: string; label: string; isCustom: boolean; custom?: CustomTabConfig }> = [
          { id: 'home', label: tr('Главная', 'Home'), isCustom: false },
          ...tabsCfg.custom_tabs.map((ct) => ({ id: ct.id, label: ct.label, isCustom: true, custom: ct })),
        ];
        if (!editableTabs.some((t) => t.id === builderTargetTab)) {
          builderTargetTab = 'home';
        }
        const currentTargetMeta = editableTabs.find((t) => t.id === builderTargetTab)!;
        const targetWidgets: TabWidgetInstance[] =
          builderTargetTab === 'home'
            ? tabsCfg.home_widgets
            : currentTargetMeta.custom?.widgets || [];
        const gridSim = simulateWidgetGrid(targetWidgets);

        return `
          <h2 class="settings-page-title">${tr('Конструктор Вкладок', 'Tab Builder')}</h2>
          <p class="settings-page-sub">${tr('Отключайте лишние вкладки, меняйте их порядок, пересобирайте «Главную» и создавайте свои вкладки.', 'Hide unused tabs, reorder them, customize Home, and create your own custom tabs.')}</p>

          <div class="settings-card">
            <div class="settings-card-title">${tr('Вкладки панели (видимость и порядок)', 'Panel tabs (visibility & order)')}</div>
            <div class="tb-tabs-list tb-tabs-grid">
              ${orderedEntries
                .map((entry, idx) => {
                  const isHidden = hiddenSet.has(entry.id);
                  const disableHide = !isHidden && visibleCount <= 1;
                  const canEditBlocks = entry.id === 'home' || entry.isCustom;
                  return `
                    <div class="tb-tab-row ${isHidden ? 'is-hidden' : ''}">
                      <div class="tb-tab-left">
                        <span class="tb-tab-ico">${entry.icon}</span>
                        <span class="tb-tab-name">${escapeHtml(entry.label)}</span>
                        ${entry.isCustom ? `<span class="tb-badge">${tr('Своя', 'Custom')}</span>` : ''}
                      </div>
                      <div class="tb-tab-actions">
                        ${
                          canEditBlocks
                            ? `<button type="button" class="st-btn tb-mini-btn ${builderTargetTab === entry.id ? 'is-accent' : ''}" data-tb-focus="${escapeHtml(entry.id)}" title="${tr('Настроить блоки', 'Edit widgets')}">${tr('Блоки', 'Widgets')}</button>`
                            : ''
                        }
                        <button type="button" class="st-btn tb-icon-btn" data-tb-move="up:${escapeHtml(entry.id)}" ${idx === 0 ? 'disabled' : ''} title="${tr('Выше', 'Move up')}">↑</button>
                        <button type="button" class="st-btn tb-icon-btn" data-tb-move="down:${escapeHtml(entry.id)}" ${idx === orderedEntries.length - 1 ? 'disabled' : ''} title="${tr('Ниже', 'Move down')}">↓</button>
                        ${
                          entry.isCustom
                            ? `<button type="button" class="st-btn is-danger tb-icon-btn" data-tb-delete="${escapeHtml(entry.id)}" title="${tr('Удалить вкладку', 'Delete tab')}">×</button>`
                            : ''
                        }
                        <button
                          type="button"
                          class="st-switch ${!isHidden ? 'is-on' : ''}"
                          data-tb-toggle="${escapeHtml(entry.id)}"
                          ${disableHide ? `disabled title="${tr('Нельзя скрыть последнюю вкладку', 'Cannot hide the last visible tab')}"` : `title="${tr('Показывать на панели', 'Show in panel')}"`}
                        ></button>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>

            <div class="tb-create-box">
              <div class="tb-create-title">${tr('Создать свою вкладку', 'Create custom tab')}</div>
              <div class="tb-create-row">
                <input
                  type="text"
                  id="input-tb-new-label"
                  class="st-input"
                  value="${escapeHtml(builderNewTabName)}"
                  placeholder="${tr('Название (например: Работа, Игры, Система)...', 'Name (e.g., Work, Gaming, System)...')}"
                />
                <button type="button" id="btn-tb-create-tab" class="st-btn is-primary">${tr('Добавить вкладку', 'Add tab')}</button>
              </div>
              <div class="tb-icons-row">
                ${customIcons.map(
                  (ic) => `
                  <button
                    type="button"
                    class="tb-ico-pick ${builderNewTabIcon === ic.id ? 'is-active' : ''}"
                    data-tb-new-icon="${ic.id}"
                    title="${ic.label}"
                  >${ic.render(14)}</button>
                `,
                ).join('')}
              </div>
            </div>
          </div>

          <div class="settings-card" id="tb-editor-card">
            <div class="settings-row" style="padding:0 0 6px 0">
              <div class="settings-row-info">
                <div class="settings-card-title" style="margin:0">
                  ${tr('Содержимое вкладки', 'Tab contents')}
                  <span class="tb-cap-pill ${gridSim.usedCells >= WIDGET_GRID_TOTAL_CELLS ? 'is-full' : ''}">
                    ${tr('Сетка 2×4', 'Grid 2×4')}: ${gridSim.usedCells}/${WIDGET_GRID_TOTAL_CELLS} ${tr('яч.', 'cells')}
                  </span>
                </div>
              </div>
              ${
                builderTargetTab === 'home'
                  ? `<button type="button" id="btn-tb-reset-home" class="st-btn">${tr('Сбросить «Главную»', 'Reset Home')}</button>`
                  : ''
              }
            </div>

            <div class="st-presets" style="margin-top:0">
              ${editableTabs
                .map(
                  (t) => `
                  <button
                    type="button"
                    class="st-preset-btn ${builderTargetTab === t.id ? 'is-active' : ''}"
                    data-tb-target="${escapeHtml(t.id)}"
                  >${escapeHtml(t.label)}</button>
                `,
                )
                .join('')}
            </div>

            ${
              currentTargetMeta.isCustom && currentTargetMeta.custom
                ? `
                  <div class="tb-custom-meta">
                    <input
                      type="text"
                      id="input-tb-rename-label"
                      class="st-input"
                      value="${escapeHtml(currentTargetMeta.custom.label)}"
                      placeholder="${tr('Название вкладки', 'Tab name')}"
                    />
                    <div class="tb-icons-row">
                      ${customIcons.map(
                        (ic) => `
                        <button
                          type="button"
                          class="tb-ico-pick ${currentTargetMeta.custom?.icon === ic.id ? 'is-active' : ''}"
                          data-tb-edit-icon="${ic.id}"
                          title="${ic.label}"
                        >${ic.render(13)}</button>
                      `,
                      ).join('')}
                    </div>
                  </div>
                `
                : ''
            }

            <div class="tb-widgets-list tb-widgets-grid">
              ${
                targetWidgets.length === 0
                  ? `<div class="st-empty-hint tb-grid-empty">${tr('На этой вкладке пока нет блоков. Выберите виджеты ниже, чтобы добавить их.', 'No widgets on this tab yet. Pick widgets below to add them.')}</div>`
                  : targetWidgets
                      .map((w) => {
                        const meta = getWidgetCatalog().find((c) => c.kind === w.kind);
                        const label = meta?.label || w.kind;
                        let extraHtml = '';

                        if (w.kind === 'action_tiles') {
                          const tileCatalog = getActionTileCatalog();
                          const saved = Array.isArray(w.settings?.tiles)
                            ? (w.settings!.tiles as ActionTileId[])
                            : [];
                          const activeSet =
                            saved.length > 0
                              ? new Set<string>(saved)
                              : new Set<string>(tileCatalog.map((t) => t.id));
                          extraHtml = `
                            <div class="tb-wg-sub">
                              <div class="tb-wg-sub-label">${tr('Плитки в этом блоке:', 'Tiles in this block:')}</div>
                              <div class="tb-tile-chips">
                                ${tileCatalog.map(
                                  (tile) => `
                                  <button
                                    type="button"
                                    class="tb-mini-chip ${activeSet.has(tile.id) ? 'is-on' : ''}"
                                    data-wg-tile-toggle="${escapeHtml(w.id)}:${tile.id}"
                                  >${escapeHtml(tile.label)}</button>
                                `,
                                ).join('')}
                              </div>
                            </div>
                          `;
                        } else if (w.kind === 'shortcuts_dock') {
                          const isCustomDock = w.settings?.mode === 'custom';
                          const customItems = Array.isArray(w.settings?.items)
                            ? (w.settings!.items as AppShortcut[])
                            : [];
                          extraHtml = `
                            <div class="tb-wg-sub">
                              <div class="tb-wg-sub-row">
                                <span class="tb-wg-sub-label">${tr('Режим дока:', 'Dock mode:')}</span>
                                <button type="button" class="tb-mini-chip ${!isCustomDock ? 'is-on' : ''}" data-wg-dock-mode="${escapeHtml(w.id)}:global">${tr('Общий док', 'Shared dock')}</button>
                                <button type="button" class="tb-mini-chip ${isCustomDock ? 'is-on' : ''}" data-wg-dock-mode="${escapeHtml(w.id)}:custom">${tr('Своя полка', 'Custom dock')}</button>
                              </div>
                              ${
                                isCustomDock
                                  ? `
                                    <div class="tb-tile-chips" style="margin-top:6px">
                                      ${customItems
                                        .map(
                                          (sc) => `
                                        <span class="tb-sc-pill">
                                          ${escapeHtml(sc.name)}
                                          <button type="button" data-wg-dock-del="${escapeHtml(w.id)}:${escapeHtml(sc.id)}" title="${tr('Убрать', 'Remove')}">×</button>
                                        </span>
                                      `,
                                        )
                                        .join('')}
                                      <button type="button" class="st-btn tb-mini-btn" data-wg-dock-add="${escapeHtml(w.id)}">${tr('+ Ярлык', '+ Shortcut')}</button>
                                    </div>
                                  `
                                  : ''
                              }
                            </div>
                          `;
                        } else if (w.kind === 'pinned_note') {
                          const curNoteId =
                            typeof w.settings?.note_id === 'string' ? w.settings.note_id : '';
                          extraHtml = `
                            <div class="tb-wg-sub">
                              <div class="tb-wg-sub-label">${tr('Какую заметку закреплять:', 'Note to pin:')}</div>
                              <div class="tb-tile-chips">
                                <button type="button" class="tb-mini-chip ${!curNoteId ? 'is-on' : ''}" data-wg-note-pick="${escapeHtml(w.id)}:">${tr('Последняя активная', 'Last active')}</button>
                                ${notesData.notes
                                  .slice(0, 8)
                                  .map(
                                    (n) => `
                                  <button
                                    type="button"
                                    class="tb-mini-chip ${curNoteId === n.id ? 'is-on' : ''}"
                                    data-wg-note-pick="${escapeHtml(w.id)}:${escapeHtml(n.id)}"
                                  >${escapeHtml((n.title || n.plain_preview || tr('Заметка', 'Note')).slice(0, 22))}</button>
                                `,
                                  )
                                  .join('')}
                              </div>
                            </div>
                          `;
                        }

                        const cols = getWidgetCols(w);
                        const rows = getWidgetRows(w);
                        const spanClass = cols === 2 ? 'is-full' : 'is-half';
                        const canGrowWidth = cols === 1 && canResizeWidgetInGrid(targetWidgets, w.id, 2, rows);
                        const canGrowHeight = rows < 4 && canResizeWidgetInGrid(targetWidgets, w.id, cols, rows + 1);
                        return `
                          <div
                            class="tb-wg-row ${spanClass}"
                            data-wg-id="${escapeHtml(w.id)}"
                            style="grid-column: span ${cols}; grid-row: span ${rows};"
                          >
                            <div class="tb-wg-top">
                              <div class="tb-wg-info">
                                <span class="tb-wg-grip" title="${tr('Перетащите мышкой для изменения порядка', 'Drag with mouse to reorder')}">${icons.grip(13)}</span>
                                <span class="tb-wg-name">${escapeHtml(label)}</span>
                                <span class="tb-size-tag">${cols}×${rows}</span>
                              </div>
                              <div class="tb-tab-actions">
                                <button
                                  type="button"
                                  class="st-btn tb-mini-btn"
                                  data-wg-span-toggle="${escapeHtml(w.id)}"
                                  ${cols === 1 && !canGrowWidth ? `disabled title="${tr('Нет места для растяжения на всю ширину', 'Not enough space to expand full width')}"` : `title="${tr('Растянуть/сузить по ширине', 'Toggle half/full width')}"`}
                                >${cols === 2 ? tr('Уже ½', '1/2 W') : tr('Шире', 'Full W')}</button>
                                <span class="tb-height-stepper" title="${tr('Растянуть/сузить по высоте (строки 1–4)', 'Resize height (1–4 rows)')}">
                                  <button type="button" class="st-btn tb-step-btn" data-wg-rows-step="dec:${escapeHtml(w.id)}" ${rows <= 1 ? 'disabled' : ''}>−</button>
                                  <span class="tb-step-val">${rows}${tr('р', 'r')}</span>
                                  <button type="button" class="st-btn tb-step-btn" data-wg-rows-step="inc:${escapeHtml(w.id)}" ${!canGrowHeight ? 'disabled' : ''}>+</button>
                                </span>
                                <button type="button" class="st-btn is-danger tb-icon-btn" data-wg-remove="${escapeHtml(w.id)}" title="${tr('Убрать блок', 'Remove widget')}">×</button>
                              </div>
                            </div>
                            ${extraHtml}
                          </div>
                        `;
                      })
                      .join('')
              }
            </div>

            <div class="tb-catalog-title">${tr('Добавить блок на', 'Add widget to')} «${escapeHtml(currentTargetMeta.label)}»</div>
            <div class="tb-catalog-grid">
              ${getWidgetCatalog().map((entry) => {
                const dims = getDefaultWidgetDimensions(entry.kind);
                const probe: TabWidgetInstance = {
                  id: '__probe__',
                  kind: entry.kind,
                  span: dims.cols === 2 ? 'full' : 'half',
                  rows: dims.rows,
                  title: '',
                  settings: {},
                };
                const canFitDefault = canAddWidgetToGrid(targetWidgets, probe);
                const probeCompact: TabWidgetInstance = {
                  ...probe,
                  span: 'half',
                  rows: 1,
                };
                const canFitAny = canFitDefault || canAddWidgetToGrid(targetWidgets, probeCompact);
                const sizeText = canFitDefault
                  ? `${dims.cols}×${dims.rows}`
                  : canFitAny
                    ? tr('1×1 (ужато)', '1×1 (fit)')
                    : tr('нет места', 'no space');
                return `
                <button
                  type="button"
                  class="tb-catalog-card ${!canFitAny ? 'is-disabled' : ''}"
                  data-wg-add-kind="${escapeHtml(entry.kind)}"
                >
                  <div class="tb-catalog-card-top">
                    <span class="tb-catalog-name">+ ${escapeHtml(entry.label)}</span>
                    <span class="tb-catalog-badges">
                      <span class="tb-size-tag">${sizeText}</span>
                    </span>
                  </div>
                  <div class="tb-catalog-desc">${escapeHtml(entry.desc)}</div>
                </button>
              `;
              }).join('')}
            </div>
          </div>
        `;
      }

      case 'appearance': {
        const pillSkins = getPillSkins();
        const skinPresets = getSkinColorPresets();
        return `
          <h2 class="settings-page-title">${tr('Внешний вид и анимации', 'Appearance & animations')}</h2>
          <p class="settings-page-sub">${tr('Тема подложки, акцентный цвет, масштаб пилюли и отклик пружин.', 'Surface theme, accent color, pill scale, and spring physics.')}</p>

          <div class="settings-card">
            <div class="settings-card-title">${tr('Тема и цвет', 'Theme & color')}</div>
            <div class="st-themes-grid">
              ${getThemes().map(
                (t) => `
                  <button
                    type="button"
                    class="st-theme-card ${config.theme === t.id ? 'is-active' : ''}"
                    data-st-theme="${t.id}"
                  >
                    <span class="st-theme-preview" style="background:${t.preview}"></span>
                    <span>${t.label}</span>
                  </button>
                `,
              ).join('')}
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Акцентный цвет', 'Accent color')}</div>
                <div class="settings-row-desc">${tr('Используется для активных кнопок, индикаторов и подсветок.', 'Used for active buttons, highlights, and indicators.')}</div>
              </div>
              <div class="st-swatches">
                ${ACCENT_PRESETS.map(
                  (hex) => `
                    <button
                      type="button"
                      class="st-swatch ${config.accent_color.toLowerCase() === hex ? 'is-active' : ''}"
                      data-st-accent="${hex}"
                      style="background:${hex}"
                      title="${hex}"
                    ></button>
                  `,
                ).join('')}
                <input
                  type="color"
                  id="input-st-accent-color"
                  class="st-color-picker"
                  value="${escapeHtml(config.accent_color)}"
                  title="${tr('Выбрать свой цвет', 'Pick custom color')}"
                />
              </div>
            </div>
          </div>

          <div class="settings-card">
            <div class="settings-card-title">${tr('Размеры и пружинные анимации', 'Dimensions & spring animations')}</div>
            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Масштаб пилюли в покое', 'Idle pill scale')}</div>
                <div class="settings-row-desc">${tr('Компактнее или крупнее (85%–115%).', 'Smaller or larger (85%–115%).')}</div>
              </div>
              <div class="st-slider-group">
                <input type="range" id="sl-pill-scale" class="st-slider" min="85" max="115" step="5" value="${Math.round((config.pill_scale ?? 1) * 100)}" />
                <span class="st-slider-val" id="val-pill-scale">${Math.round((config.pill_scale ?? 1) * 100)}%</span>
              </div>
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Скорость анимаций', 'Animation speed')}</div>
                <div class="settings-row-desc">${tr('Множитель жёсткости пружины раскрытия и схлопывания.', 'Spring stiffness multiplier for expand and collapse.')}</div>
              </div>
              <div class="st-slider-group">
                <input type="range" id="sl-anim-speed" class="st-slider" min="60" max="180" step="10" value="${Math.round(config.animation_speed * 100)}" />
                <span class="st-slider-val" id="val-anim-speed">${config.animation_speed.toFixed(1)}×</span>
              </div>
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Задержка раскрытия', 'Expand delay')}</div>
                <div class="settings-row-desc">${tr('Пауза при наведении курсора, чтобы остров не мигал случайно.', 'Hover pause so the island does not flicker accidentally.')}</div>
              </div>
              <div class="st-slider-group">
                <input type="range" id="sl-expand-delay" class="st-slider" min="40" max="400" step="20" value="${config.expand_delay_ms}" />
                <span class="st-slider-val" id="val-expand-delay">${config.expand_delay_ms} ${tr('мс', 'ms')}</span>
              </div>
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Задержка схлопывания', 'Collapse delay')}</div>
                <div class="settings-row-desc">${tr('Сколько держать панель открытой после ухода курсора.', 'How long to keep the panel open after pointer leaves.')}</div>
              </div>
              <div class="st-slider-group">
                <input type="range" id="sl-collapse-delay" class="st-slider" min="150" max="1000" step="50" value="${config.collapse_delay_ms}" />
                <span class="st-slider-val" id="val-collapse-delay">${config.collapse_delay_ms} ${tr('мс', 'ms')}</span>
              </div>
            </div>
          </div>

          <div class="settings-card">
            <div class="settings-card-title">${tr('Жилец пилюли (сменный скин-персонаж)', 'Pill dweller (switchable character skin)')}</div>
            <div class="st-skins-grid">
              ${pillSkins.map((sk) => {
                const active = normalizePillSkin(config.pill_skin) === sk.id;
                const skinColor = normalizeSkinColor(config.pill_skin_color);
                return `
                  <button
                    type="button"
                    class="st-skin-card ${active ? 'is-active' : ''}"
                    data-st-skin="${sk.id}"
                    style="--skin-accent: ${skinColor || sk.accent};"
                  >
                    <span class="st-skin-avatar">${renderSkinAvatarSvg(sk.id, 'idle', 30, skinColor)}</span>
                    <span class="st-skin-meta">
                      <span class="st-skin-name">${sk.name}</span>
                      <span class="st-skin-desc">${sk.subtitle}</span>
                    </span>
                  </button>
                `;
              }).join('')}
            </div>

            ${(() => {
              const curHex = normalizeSkinColor(config.pill_skin_color);
              const fallbackAccent =
                pillSkins.find((s) => s.id === normalizePillSkin(config.pill_skin))?.accent ||
                '#fbbf24';
              const displayHex = curHex || fallbackAccent;
              const rgb = hexToRgb(displayHex) || { r: 251, g: 191, b: 36 };
              const rgbCode = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
              return `
                <div class="st-skin-color-box">
                  <div class="settings-row">
                    <div class="settings-row-info">
                      <div class="settings-row-label">${tr('Цвет жильца', 'Dweller color')}</div>
                      <div class="settings-row-desc">${curHex ? `${tr('Задан вручную', 'Custom color')}: ${rgbCode} (${curHex.toUpperCase()})` : tr('Авто — родная палитра персонажа и реакция на настроение.', 'Auto — native palette and mood reactions.')}</div>
                    </div>
                    <div class="st-swatches">
                      <button
                        type="button"
                        id="btn-st-skin-color-auto"
                        class="st-preset-btn ${!curHex ? 'is-active' : ''}"
                      >${tr('Авто', 'Auto')}</button>
                      ${skinPresets.map(
                        (p) => `
                          <button
                            type="button"
                            class="st-swatch ${curHex === p.hex ? 'is-active' : ''}"
                            data-st-skin-color="${p.hex}"
                            style="background:${p.hex}"
                            title="${p.label} (${p.hex})"
                          ></button>
                        `,
                      ).join('')}
                      <input
                        type="color"
                        id="input-st-skin-color-picker"
                        class="st-color-picker"
                        value="${displayHex}"
                        title="${tr('Выбрать произвольный цвет', 'Pick custom color')}"
                      />
                    </div>
                  </div>

                  <div class="st-rgb-row">
                    <span class="st-rgb-preview" id="st-skin-rgb-preview" style="background:${displayHex}"></span>
                    <label class="st-rgb-chan">
                      <span>R</span>
                      <input type="number" id="input-st-skin-r" class="st-input st-rgb-num" min="0" max="255" value="${rgb.r}" />
                    </label>
                    <label class="st-rgb-chan">
                      <span>G</span>
                      <input type="number" id="input-st-skin-g" class="st-input st-rgb-num" min="0" max="255" value="${rgb.g}" />
                    </label>
                    <label class="st-rgb-chan">
                      <span>B</span>
                      <input type="number" id="input-st-skin-b" class="st-input st-rgb-num" min="0" max="255" value="${rgb.b}" />
                    </label>
                    <input
                      type="text"
                      id="input-st-skin-rgb"
                      class="st-input st-rgb-code"
                      value="${rgbCode}"
                      placeholder="${tr('rgb(255, 140, 60) или 255, 140, 60', 'rgb(255, 140, 60) or 255, 140, 60')}"
                      autocomplete="off"
                    />
                    <button type="button" id="btn-st-skin-rgb-apply" class="st-btn is-primary">${tr('Применить', 'Apply')}</button>
                  </div>
                </div>
              `;
            })()}
          </div>

          <div class="settings-card">
            <div class="settings-card-title">${tr('Живые эффекты и сезонный режим', 'Live effects & seasonal mode')}</div>
            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Пульсация края в такт музыке', 'Music-reactive edge pulse')}</div>
                <div class="settings-row-desc">${tr('Контур острова светится и упруго пульсирует под реальный бит воспроизведения (0% CPU на паузе).', 'The island border glows and pulses with the audio beat (0% CPU when paused).')}</div>
              </div>
              <button
                type="button"
                id="btn-st-music-pulse"
                class="st-switch ${config.music_pulse ? 'is-on' : ''}"
              ></button>
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Сезонный режим (снег и гирлянда)', 'Seasonal mode (snow & lights)')}</div>
                <div class="settings-row-desc">${tr('Тёплая гирлянда вдоль верхней кромки и мягкий снегопад внутри острова.', 'Warm string lights along the top edge and soft snowfall inside the island.')}</div>
              </div>
              <div class="st-presets" style="margin-top:0">
                ${[
                  { id: 'auto', label: tr('Авто (зимой)', 'Auto (winter)') },
                  { id: 'winter', label: tr('Зима всегда', 'Always winter') },
                  { id: 'off', label: tr('Выкл', 'Off') },
                ]
                  .map(
                    (opt) => `
                      <button
                        type="button"
                        class="st-preset-btn ${(config.seasonal_mode || 'auto') === opt.id ? 'is-active' : ''}"
                        data-st-seasonal="${opt.id}"
                      >${opt.label}</button>
                    `,
                  )
                  .join('')}
              </div>
            </div>
          </div>
        `;
      }

      case 'pill': {
        const items: Array<{
          key: keyof Omit<PillWidgetsConfig, 'metrics_interval_ms' | 'currency_pair'>;
          label: string;
          desc: string;
        }> = [
          { key: 'show_battery', label: tr('Батарея ноутбука', 'Laptop battery'), desc: tr('На стационарном ПК скрывается автоматически.', 'Automatically hidden on desktop PCs.') },
          { key: 'show_bluetooth', label: tr('Заряд Bluetooth-устройств', 'Bluetooth battery'), desc: tr('Показывает подключённые наушники и аксессуары с зарядом.', 'Shows battery level of connected headphones and accessories.') },
          { key: 'show_cpu', label: tr('Загрузка CPU', 'CPU usage'), desc: tr('Текущая нагрузка процессора в процентах.', 'Current processor load percentage.') },
          { key: 'show_ram', label: tr('Использование RAM', 'RAM usage'), desc: tr('Доля занятой оперативной памяти.', 'Percentage of memory currently in use.') },
          { key: 'show_network', label: tr('Скорость сети', 'Network speed'), desc: tr('Компактный индикатор входящей/исходящей скорости.', 'Compact download/upload speed indicator.') },
          { key: 'show_currency', label: tr('Курс валюты или крипты', 'Currency / crypto ticker'), desc: tr('Компактный курс выбранной пары в свёрнутой пилюле.', 'Compact rate badge for the selected pair in the idle pill.') },
          { key: 'show_privacy', label: tr('Микрофон и камера заняты', 'Mic & camera activity'), desc: tr('Зелёные индикаторы при активном микрофоне или веб-камере (скрываются в простое).', 'Green indicators when mic or webcam is active (hidden when idle).') },
          { key: 'show_keyboard', label: tr('Раскладка и Caps Lock', 'Keyboard layout & Caps Lock'), desc: tr('Текущий язык ввода (RU/EN) и подсветка активного CAPS.', 'Current input language and active CAPS highlight.') },
          { key: 'show_downloads', label: tr('Прогресс загрузок', 'Download progress'), desc: tr('Активные загрузки браузеров (.crdownload/.part) и Steam.', 'Active browser (.crdownload/.part) and Steam downloads.') },
          { key: 'show_win_notifications', label: tr('Уведомления Windows', 'Windows notifications'), desc: tr('Показ новых системных уведомлений в острове и счётчик непрочитанных.', 'Shows incoming system notifications and unread counter.') },
          { key: 'show_copied_badge', label: tr('Индикатор «Скопировано»', '“Copied” indicator'), desc: tr('Короткая зелёная отметка в пилюле при копировании в буфер.', 'Brief green badge in the pill on clipboard copy.') },
          { key: 'show_apps_status', label: tr('Статус Steam и OBS', 'Steam & OBS status'), desc: tr('Запущенная игра в Steam и статус записи/эфира OBS Studio.', 'Running Steam game and OBS Studio recording/streaming status.') },
          { key: 'show_pill_lyrics', label: tr('Текст песни в пилюле', 'Lyrics in pill'), desc: tr('Показывает текущую строку синхронизированного текста (LRCLIB) прямо в свёрнутой пилюле.', 'Displays the current synced lyric line (LRCLIB) in the collapsed pill.') },
        ];
        const currencyPairs = ['USD/RUB', 'EUR/RUB', 'USD/KZT', 'BTC/USD', 'ETH/USD', 'TON/USD'];
        const curPair = (config.pill.currency_pair || 'USD/RUB').toUpperCase();
        return `
          <h2 class="settings-page-title">${tr('Что показывать в пилюле', 'Pill indicators')}</h2>
          <p class="settings-page-sub">${tr('Выключенные метрики не опрашиваются и не расходуют CPU.', 'Disabled metrics are not polled and consume zero CPU.')}</p>

          <div class="settings-card">
            <div class="settings-card-title">${tr('Виджеты состояния Idle', 'Idle pill widgets')}</div>
            ${items
              .map(
                (it) => `
                  <div class="settings-row">
                    <div class="settings-row-info">
                      <div class="settings-row-label">${it.label}</div>
                      <div class="settings-row-desc">${it.desc}</div>
                    </div>
                    <button
                      type="button"
                      class="st-switch ${config.pill[it.key] ? 'is-on' : ''}"
                      data-st-pill="${it.key}"
                    ></button>
                  </div>
                `,
              )
              .join('')}

            ${
              config.pill.show_currency
                ? `
            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Пара для пилюли', 'Ticker pair')}</div>
                <div class="settings-row-desc">${tr('Выберите валюту или криптовалюту (обновляется из кэша без лишних запросов).', 'Choose a fiat or crypto pair (uses cached updates).')}</div>
              </div>
              <div class="st-seg">
                ${currencyPairs
                  .map(
                    (pair) => `
                  <button
                    type="button"
                    class="st-seg-btn ${curPair === pair ? 'is-active' : ''}"
                    data-st-pill-pair="${pair}"
                  >${pair}</button>
                `,
                  )
                  .join('')}
              </div>
            </div>
            `
                : ''
            }

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Интервал обновления метрик', 'Metrics refresh interval')}</div>
                <div class="settings-row-desc">${tr('Частота обновления CPU/RAM/сети (по умолчанию 1.5 сек).', 'Polling rate for CPU/RAM/network (default 1.5 s).')}</div>
              </div>
              <div class="st-slider-group">
                <input type="range" id="sl-metrics-interval" class="st-slider" min="1000" max="5000" step="250" value="${config.pill.metrics_interval_ms}" />
                <span class="st-slider-val" id="val-metrics-interval">${(config.pill.metrics_interval_ms / 1000).toFixed(2)} ${tr('с', 's')}</span>
              </div>
            </div>
          </div>
        `;
      }

      case 'weather':
        return `
          <h2 class="settings-page-title">${tr('Погода (Open-Meteo)', 'Weather (Open-Meteo)')}</h2>
          <p class="settings-page-sub">${tr('Автоматическое определение города по IP или ручной выбор без API-ключей.', 'Automatic IP geolocation or manual city lookup with no API keys.')}</p>

          <div class="settings-card">
            <div class="settings-card-title">${tr('Местоположение', 'Location')}</div>
            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Определять город автоматически по IP', 'Detect city automatically by IP')}</div>
                <div class="settings-row-desc">${tr('Текущий выбор', 'Current selection')}: ${config.weather.auto_location ? tr('Авто по IP', 'Auto by IP') : escapeHtml(config.weather.manual_city || tr('Не задан', 'Not set'))}</div>
              </div>
              <button
                type="button"
                id="btn-st-weather-auto"
                class="st-switch ${config.weather.auto_location ? 'is-on' : ''}"
              ></button>
            </div>

            <div class="st-inline-form">
              <input
                type="text"
                id="input-st-city"
                class="st-input"
                value="${escapeHtml(cityQuery)}"
                placeholder="${tr('Найти город (например, Москва, Санкт-Петербург, London)…', 'Search city (e.g., London, New York, Berlin)…')}"
                autocomplete="off"
              />
            </div>

            ${
              cityResults.length > 0
                ? `
                  <div class="st-city-results">
                    ${cityResults
                      .map(
                        (c, idx) => `
                          <button type="button" class="st-city-opt" data-st-city-idx="${idx}">
                            <span><strong>${escapeHtml(c.name)}</strong></span>
                            <span style="color:var(--st-muted)">${escapeHtml([c.admin1, c.country].filter(Boolean).join(', '))}</span>
                          </button>
                        `,
                      )
                      .join('')}
                  </div>
                `
                : ''
            }

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Период обновления кэша', 'Cache refresh interval')}</div>
                <div class="settings-row-desc">${tr('Как часто запрашивать свежий прогноз у Open-Meteo.', 'How often to fetch fresh forecasts from Open-Meteo.')}</div>
              </div>
              <div class="st-slider-group">
                <input type="range" id="sl-weather-interval" class="st-slider" min="10" max="60" step="5" value="${config.weather.refresh_interval_min}" />
                <span class="st-slider-val" id="val-weather-interval">${config.weather.refresh_interval_min} ${tr('мин', 'min')}</span>
              </div>
            </div>
          </div>
        `;

      case 'apps':
        return `
          <h2 class="settings-page-title">${tr('Ярлыки и провайдеры чата', 'Shortcuts & AI Chat')}</h2>
          <p class="settings-page-sub">${tr('Быстрые приложения на «Главной», ключ Gemini API (ai.google.com) и веб-сервисы во вкладке «Чат».', 'Quick app shortcuts, Gemini API key (ai.google.com), and web AI providers in the Chat tab.')}</p>

          <div class="settings-card">
            <div class="settings-row">
              <div>
                <div class="settings-card-title">Gemini API (ai.google.com)</div>
                <div class="settings-row-desc">${tr('Ключ для нативного стриминг-чата Gemini без открытия браузера. Хранится только локально в config.json.', 'API key for native streaming Gemini chat without opening a browser. Stored locally in config.json.')}</div>
              </div>
              <button type="button" id="btn-st-gemini-get-key" class="st-btn">
                ${icons.externalLink(13)}
                <span>${tr('Получить ключ', 'Get API key')}</span>
              </button>
            </div>

            <div class="st-inline-form">
              <input
                type="${geminiKeyVisible ? 'text' : 'password'}"
                id="input-st-gemini-key"
                class="st-input"
                value="${escapeHtml(config.chat.gemini_api_key || '')}"
                placeholder="${tr('Вставьте API-ключ Google AI (AIza...)', 'Paste Google AI API key (AIza...)')}"
                autocomplete="off"
                spellcheck="false"
              />
              <button type="button" id="btn-st-gemini-eye" class="st-btn">
                ${geminiKeyVisible ? tr('Скрыть', 'Hide') : tr('Показать', 'Show')}
              </button>
              <button type="button" id="btn-st-gemini-save" class="st-btn is-primary">${tr('Сохранить', 'Save')}</button>
              ${
                config.chat.gemini_api_key
                  ? `<button type="button" id="btn-st-gemini-clear" class="st-btn is-danger">${tr('Удалить', 'Remove')}</button>`
                  : ''
              }
            </div>

            <div class="settings-row" style="margin-top:4px">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Модель Gemini', 'Gemini model')}</div>
                <div class="settings-row-desc">${tr('Актуальные модели Gemini 4 или выберите из списка вашего ключа.', 'Latest Gemini 4 models or fetch available models for your key.')}</div>
              </div>
              <button
                type="button"
                id="btn-st-gemini-fetch-models"
                class="st-btn"
                ${geminiModelsBusy || !config.chat.gemini_api_key ? 'disabled' : ''}
              >${geminiModelsBusy ? tr('Загрузка…', 'Loading…') : tr('Загрузить с API', 'Fetch from API')}</button>
            </div>

            <div class="st-presets" style="margin-top:0">
              ${(
                geminiModelsList.length > 0
                  ? geminiModelsList.slice(0, 10)
                  : [
                      { id: 'gemini-4-hydrogen', display_name: 'gemini-4-hydrogen' },
                      { id: 'gemini-4-neon', display_name: 'gemini-4-neon' },
                      { id: 'gemini-4-carbon', display_name: 'gemini-4-carbon' },
                      { id: 'gemini-3.5-flash', display_name: 'gemini-3.5-flash' },
                    ]
              )
                .map(
                  (m) => `
                    <button
                      type="button"
                      class="st-preset-btn ${(config.chat.gemini_model || 'gemini-4-hydrogen') === m.id ? 'is-active' : ''}"
                      data-st-gemini-model="${escapeHtml(m.id)}"
                      title="${escapeHtml(m.display_name)}"
                    >${escapeHtml(m.id)}</button>
                  `,
                )
                .join('')}
            </div>

            <div class="st-inline-form">
              <input
                type="text"
                id="input-st-gemini-model"
                class="st-input"
                value="${escapeHtml(config.chat.gemini_model || 'gemini-4-hydrogen')}"
                placeholder="${tr('ID модели (например gemini-4-hydrogen)', 'Model ID (e.g., gemini-4-hydrogen)')}"
                autocomplete="off"
                spellcheck="false"
              />
              <button type="button" id="btn-st-gemini-model-save" class="st-btn">${tr('Задать ID', 'Set ID')}</button>
            </div>
          </div>

          <div class="settings-card">
            <div class="settings-row">
              <div class="settings-card-title">${tr('Ярлыки приложений', 'App shortcuts')} (${shortcuts.length})</div>
              <button type="button" id="btn-st-add-shortcut" class="st-btn is-primary">
                ${icons.plus(13)}
                <span>${tr('Добавить .exe / .lnk', 'Add .exe / .lnk')}</span>
              </button>
            </div>
            <div class="st-list">
              ${
                shortcuts.length === 0
                  ? `<div class="settings-row-desc">${tr('Пока нет ярлыков. Добавьте через кнопку выше или перетащите файл на остров.', 'No shortcuts yet. Add one above or drag-and-drop an app onto the island.')}</div>`
                  : shortcuts
                      .map(
                        (sc) => `
                          <div class="st-list-item">
                            <div class="st-list-main">
                              ${
                                sc.icon
                                  ? `<img class="st-list-icon" src="${sc.icon}" alt="" />`
                                  : icons.appFallback(18)
                              }
                              <div class="st-list-text">
                                <div class="st-list-name">${escapeHtml(sc.name)}</div>
                                <div class="st-list-sub">${escapeHtml(sc.path)}</div>
                              </div>
                            </div>
                            <button type="button" class="st-btn is-danger" data-st-del-shortcut="${escapeHtml(sc.id)}">
                              ${icons.trash(13)}
                            </button>
                          </div>
                        `,
                      )
                      .join('')
              }
            </div>
          </div>

          <div class="settings-card">
            <div class="settings-row">
              <div class="settings-card-title">${tr('Провайдеры вкладки «Чат»', 'Chat tab web providers')} (${config.chat.providers.length})</div>
              <button type="button" id="btn-st-reset-chat" class="st-btn">${tr('Сбросить по умолчанию', 'Reset defaults')}</button>
            </div>

            <div class="st-list">
              ${config.chat.providers
                .map(
                  (p) => `
                    <div class="st-list-item">
                      <div class="st-list-main">
                        ${icons.chat(15)}
                        <div class="st-list-text">
                          <div class="st-list-name">${escapeHtml(p.name)}</div>
                          <div class="st-list-sub">${escapeHtml(p.url)}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        class="st-btn is-danger"
                        data-st-del-chat="${escapeHtml(p.id)}"
                        ${config.chat.providers.length <= 1 ? 'disabled' : ''}
                        title="${tr('Удалить провайдера', 'Remove provider')}"
                      >
                        ${icons.trash(13)}
                      </button>
                    </div>
                  `,
                )
                .join('')}
            </div>

            <div class="st-inline-form">
              <input type="text" id="input-st-chat-name" class="st-input" placeholder="${tr('Название (например, Claude)', 'Name (e.g., Claude)')}" />
              <input type="text" id="input-st-chat-url" class="st-input" placeholder="https://claude.ai/" />
              <button type="button" id="btn-st-add-chat" class="st-btn is-primary">
                ${icons.plus(13)}
                <span>${tr('Добавить', 'Add')}</span>
              </button>
            </div>
          </div>

          <div class="settings-card">
            <div class="settings-card-title">${tr('Вкладка Календарь', 'Calendar Tab')}</div>
            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Адрес календаря', 'Calendar URL')}</div>
                <div class="settings-row-desc">${tr('По умолчанию используется Google Calendar (общий профиль входа с Чатом). Можно указать другой HTTPS-календарь.', 'Defaults to Google Calendar (shares sign-in session with Chat). You can also enter another HTTPS calendar URL.')}</div>
              </div>
            </div>
            <div class="st-inline-form">
              <input
                type="text"
                id="input-st-calendar-url"
                class="st-input"
                value="${escapeHtml(config.calendar_url || 'https://calendar.google.com/calendar/u/0/r')}"
                placeholder="https://calendar.google.com/calendar/u/0/r"
              />
              <button type="button" id="btn-st-save-cal-url" class="st-btn is-primary">${tr('Сохранить', 'Save')}</button>
              <button type="button" id="btn-st-reset-cal-url" class="st-btn">${tr('Сбросить', 'Reset')}</button>
            </div>
          </div>
        `;

      case 'clipboard':
        return `
          <h2 class="settings-page-title">${tr('Буфер обмена', 'Clipboard history')}</h2>
          <p class="settings-page-sub">${tr('Лимит локальной истории, уведомления и фильтр менеджеров паролей.', 'Local history limit, copy badges, and password manager exclusions.')}</p>

          <div class="settings-card">
            <div class="settings-card-title">${tr('Хранение и уведомления', 'Storage & notifications')}</div>
            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Лимит записей в истории', 'History item limit')}</div>
                <div class="settings-row-desc">${tr('Старые незакреплённые записи автоматически удаляются.', 'Older unpinned items are removed automatically.')}</div>
              </div>
              <div class="st-slider-group">
                <input type="range" id="sl-clip-limit" class="st-slider" min="20" max="500" step="10" value="${config.clipboard.max_items}" />
                <span class="st-slider-val" id="val-clip-limit">${config.clipboard.max_items}</span>
              </div>
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Уведомление «Скопировано: …» в пилюле', '“Copied: …” toast in pill')}</div>
                <div class="settings-row-desc">${tr('Показывать короткий тост при копировании нового фрагмента.', 'Show a brief toast whenever something new is copied.')}</div>
              </div>
              <button
                type="button"
                id="btn-st-clip-notif"
                class="st-switch ${config.clipboard.show_copy_notification ? 'is-on' : ''}"
              ></button>
            </div>
          </div>

          <div class="settings-card">
            <div class="settings-card-title">${tr('Исключённые процессы (не записывать пароли)', 'Excluded processes (password privacy)')}</div>
            <div class="st-tags">
              ${config.clipboard.excluded_processes
                .map(
                  (proc) => `
                    <span class="st-tag">
                      <span>${escapeHtml(proc)}</span>
                      <button type="button" data-st-del-proc="${escapeHtml(proc)}" title="${tr('Удалить', 'Remove')}">${icons.close(11)}</button>
                    </span>
                  `,
                )
                .join('')}
            </div>

            <div class="st-inline-form">
              <input type="text" id="input-st-proc" class="st-input" placeholder="${tr('Имя процесса, например KeePassXC.exe', 'Process name, e.g., KeePassXC.exe')}" />
              <button type="button" id="btn-st-add-proc" class="st-btn is-primary">${tr('Добавить', 'Add')}</button>
            </div>
          </div>
        `;

      case 'hotkeys':
        return `
          <h2 class="settings-page-title">${tr('Глобальные горячие клавиши', 'Global Hotkeys')}</h2>
          <p class="settings-page-sub">${tr('Работают поверх любых приложений. Кликни в поле и нажми нужное сочетание.', 'Work globally across all apps. Click a field and press your desired key combination.')}</p>

          <div class="settings-card">
            <div class="settings-card-title">${tr('Управление островом и захватом', 'Island & capture controls')}</div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Командная строка', 'Command palette')}</div>
                <div class="settings-row-desc">${tr('Поиск программ/файлов, калькулятор, валюты, таймеры и яркость.', 'Search apps/files, calculator, currencies, timers, and brightness.')}</div>
              </div>
              <input
                type="text"
                id="input-st-hk-command"
                class="st-input st-hotkey-input"
                value="${escapeHtml(config.command_hotkey)}"
                readonly
                title="${tr('Нажмите и введите комбинацию клавиш', 'Click and press a key combination')}"
              />
            </div>

            <div class="st-presets">
              ${['Alt+Space', 'Ctrl+Space', 'Alt+Shift+Space', 'Ctrl+Shift+K']
                .map(
                  (hk) => `
                    <button
                      type="button"
                      class="st-preset-btn ${config.command_hotkey === hk ? 'is-active' : ''}"
                      data-st-hk-command="${hk}"
                    >${hk}</button>
                  `,
                )
                .join('')}
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Показать / скрыть остров', 'Show / hide island')}</div>
                <div class="settings-row-desc">${tr('Быстро прячет остров с экрана или возвращает его обратно.', 'Quickly hides the island from view or restores it.')}</div>
              </div>
              <input
                type="text"
                id="input-st-hk-toggle"
                class="st-input st-hotkey-input"
                value="${escapeHtml(config.toggle_island_hotkey)}"
                readonly
                title="${tr('Нажмите и введите комбинацию клавиш', 'Click and press a key combination')}"
              />
            </div>

            <div class="st-presets">
              ${['Ctrl+Shift+I', 'Alt+Shift+I', 'Ctrl+Alt+I', 'F8']
                .map(
                  (hk) => `
                    <button
                      type="button"
                      class="st-preset-btn ${config.toggle_island_hotkey === hk ? 'is-active' : ''}"
                      data-st-hk-toggle="${hk}"
                    >${hk}</button>
                  `,
                )
                .join('')}
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Скриншот области', 'Region screenshot')}</div>
                <div class="settings-row-desc">${tr('Запускает оверлей выделения области с редактором разметки.', 'Opens the region capture overlay with markup editor.')}</div>
              </div>
              <input
                type="text"
                id="input-st-hk-region"
                class="st-input st-hotkey-input"
                value="${escapeHtml(config.screenshot.region_hotkey)}"
                readonly
                title="${tr('Нажмите и введите комбинацию клавиш', 'Click and press a key combination')}"
              />
            </div>

            <div class="st-presets">
              ${['Ctrl+Shift+S', 'Alt+Shift+S', 'PrintScreen', 'F9']
                .map(
                  (hk) => `
                    <button
                      type="button"
                      class="st-preset-btn ${config.screenshot.region_hotkey === hk ? 'is-active' : ''}"
                      data-st-hk-region="${hk}"
                    >${hk}</button>
                  `,
                )
                .join('')}
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Исправить раскладку (RU↔EN)', 'Fix keyboard layout (RU↔EN)')}</div>
                <div class="settings-row-desc">${tr('Переводит выделенный текст или последнее набранное слово в любом окне («ghbdtn» → «привет»).', 'Converts selected text or the last typed word in any window (“ghbdtn” → “привет”).')}</div>
              </div>
              <input
                type="text"
                id="input-st-hk-layout"
                class="st-input st-hotkey-input"
                value="${escapeHtml(config.layout_fix_hotkey || 'Ctrl+Shift+L')}"
                readonly
                title="${tr('Нажмите и введите комбинацию клавиш', 'Click and press a key combination')}"
              />
            </div>

            <div class="st-presets">
              ${['Ctrl+Shift+L', 'Alt+Shift+L', 'Ctrl+Alt+L', 'Pause']
                .map(
                  (hk) => `
                    <button
                      type="button"
                      class="st-preset-btn ${(config.layout_fix_hotkey || 'Ctrl+Shift+L') === hk ? 'is-active' : ''}"
                      data-st-hk-layout="${hk}"
                    >${hk}</button>
                  `,
                )
                .join('')}
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">${tr('Голос в текст (диктовка)', 'Voice typing (dictation)')}</div>
                <div class="settings-row-desc">${tr('Запускает голосовой ввод Windows (RU/EN) прямо в текущее активное поле ввода.', 'Starts Windows voice typing directly in the active text field.')}</div>
              </div>
              <input
                type="text"
                id="input-st-hk-voice"
                class="st-input st-hotkey-input"
                value="${escapeHtml(config.voice_hotkey || 'Ctrl+Shift+M')}"
                readonly
                title="${tr('Нажмите и введите комбинацию клавиш', 'Click and press a key combination')}"
              />
            </div>

            <div class="st-presets">
              ${['Ctrl+Shift+M', 'Alt+Shift+M', 'Ctrl+Alt+M', 'F7']
                .map(
                  (hk) => `
                    <button
                      type="button"
                      class="st-preset-btn ${(config.voice_hotkey || 'Ctrl+Shift+M') === hk ? 'is-active' : ''}"
                      data-st-hk-voice="${hk}"
                    >${hk}</button>
                  `,
                )
                .join('')}
            </div>
          </div>
        `;
    }
  };

  const renderAll = (preserveCityFocus = false, resetScroll = false): void => {
    const prevScroll = resetScroll
      ? 0
      : document.getElementById('settings-main')?.scrollTop ?? 0;
    const prevCity = document.getElementById('input-st-city') as HTMLInputElement | null;
    const selPos =
      preserveCityFocus && prevCity && document.activeElement === prevCity
        ? prevCity.selectionStart
        : null;

    app.innerHTML = `
      <div class="settings-shell">
        <aside class="settings-sidebar">
          <div class="settings-brand">
            <span class="settings-brand-dot">${icons.sparkles(15)}</span>
            <div>
              <div class="settings-brand-title">Win Island</div>
              <div class="settings-brand-sub">${tr('Настройки', 'Settings')}</div>
            </div>
          </div>

          <nav class="settings-nav">
            ${getSections().map(
              (sec) => `
                <button
                  type="button"
                  class="settings-nav-btn ${sec.id === activeSection ? 'is-active' : ''}"
                  data-st-section="${sec.id}"
                >
                  ${sec.icon}
                  <span>${sec.label}</span>
                </button>
              `,
            ).join('')}
          </nav>

          <div id="settings-toast" class="settings-toast">${tr('Сохранено', 'Saved')}</div>
        </aside>

        <main class="settings-main" id="settings-main">
          ${renderSection()}
        </main>
      </div>
    `;

    const nextMain = document.getElementById('settings-main');
    if (nextMain && prevScroll > 0) {
      nextMain.scrollTop = prevScroll;
    }

    if (preserveCityFocus) {
      const nextCity = document.getElementById('input-st-city') as HTMLInputElement | null;
      if (nextCity) {
        nextCity.focus();
        if (selPos !== null) nextCity.setSelectionRange(selPos, selPos);
      }
    }
  };

  app.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;

    const navBtn = target.closest<HTMLButtonElement>('[data-st-section]');
    if (navBtn && navBtn.dataset.stSection) {
      activeSection = navBtn.dataset.stSection as SectionId;
      renderAll(false, true);
      return;
    }

    const langBtn = target.closest<HTMLButtonElement>('[data-st-lang]');
    if (langBtn && langBtn.dataset.stLang) {
      const nextLang = langBtn.dataset.stLang;
      void updateGeneralSettings({ language: nextLang })
        .then((updated) => {
          config = updated;
          setLang(updated.language);
          renderAll();
          showToast(tr('Язык изменён: Русский', 'Language set to English'));
        })
        .catch((err) => showToast(String(err), true));
      return;
    }

    if (target.closest('#btn-st-autostart')) {
      void updateGeneralSettings({ autostart: !config.autostart })
        .then((updated) => {
          config = updated;
          renderAll();
          showToast(
            updated.autostart
              ? tr('Автозапуск включён', 'Autostart enabled')
              : tr('Автозапуск отключён', 'Autostart disabled'),
          );
        })
        .catch((err) => showToast(String(err), true));
      return;
    }

    if (target.closest('#btn-st-toggle-vis')) {
      void toggleIslandVisible().then((hidden) => {
        islandHidden = hidden;
        renderAll();
        showToast(hidden ? tr('Остров скрыт', 'Island hidden') : tr('Остров показан', 'Island shown'));
      });
      return;
    }

    if (target.closest('#btn-st-recenter')) {
      void recenterIsland()
        .then(() => showToast(tr('Позиция пересчитана', 'Position recentered')))
        .catch((err) => showToast(String(err), true));
      return;
    }

    if (target.closest('#btn-st-pos-reset')) {
      const cur = config.island_position || { anchor: 'center', offset_x: 0, offset_y: 0 };
      void updateGeneralSettings({
        island_position: {
          anchor: 'center',
          offset_x: 0,
          offset_y: 0,
          floating: Boolean(cur.floating),
          float_x: null,
          float_y: null,
          expand_up: false,
        },
      })
        .then((updated) => {
          config = updated;
          renderAll();
          showToast(tr('Положение сброшено в центр (0, 0)', 'Position reset to center (0, 0)'));
        })
        .catch((err) => showToast(String(err), true));
      return;
    }

    const expandModeBtn = target.closest<HTMLButtonElement>('[data-st-expand-mode]');
    if (expandModeBtn && expandModeBtn.dataset.stExpandMode) {
      const mode = expandModeBtn.dataset.stExpandMode === 'click' ? 'click' : 'hover';
      void updateGeneralSettings({ expand_mode: mode })
        .then((updated) => {
          config = updated;
          renderAll();
          showToast(
            mode === 'click'
              ? tr('Раскрытие по клику ЛКМ включено', 'Left-click expand mode enabled')
              : tr('Раскрытие при наведении включено', 'Hover expand mode enabled'),
          );
        })
        .catch((err) => showToast(String(err), true));
      return;
    }

    const visModeBtn = target.closest<HTMLButtonElement>('[data-st-vis-mode]');
    if (visModeBtn && visModeBtn.dataset.stVisMode) {
      const vmode = visModeBtn.dataset.stVisMode;
      void updateGeneralSettings({ visibility_mode: vmode })
        .then((updated) => {
          config = updated;
          renderAll();
          showToast(tr('Режим видимости обновлён', 'Visibility mode updated'));
        })
        .catch((err) => showToast(String(err), true));
      return;
    }

    if (target.closest('#btn-st-open-data-dir')) {
      void openDataDir().catch((err) => showToast(String(err), true));
      return;
    }

    if (target.closest('#btn-st-check-updates') && !checkingUpdates) {
      checkingUpdates = true;
      renderAll();
      void checkForUpdates()
        .then((next) => {
          updateInfo = next;
          if (next.status === 'available' && next.latest_version) {
            showToast(tr(`Доступно обновление ${next.latest_version}`, `Update ${next.latest_version} available`));
          } else if (next.status === 'up_to_date') {
            showToast(tr('Установлена актуальная версия', 'You are on the latest version'));
          } else if (next.status === 'error') {
            showToast(next.message || tr('Ошибка проверки обновлений', 'Update check failed'), true);
          }
        })
        .catch((err) => showToast(String(err), true))
        .finally(() => {
          checkingUpdates = false;
          renderAll();
        });
      return;
    }

    if (target.closest('#btn-st-install-update')) {
      void installAvailableUpdate()
        .then((msg) => showToast(msg))
        .catch((err) => showToast(String(err), true));
      return;
    }

    if (target.closest('#btn-st-open-release')) {
      const url = updateInfo.release_url || 'https://github.com/dfhhgeey/winlet/releases';
      void openExternalTarget(url);
      return;
    }

    if (target.closest('#btn-st-save-cal-url')) {
      const input = document.getElementById('input-st-calendar-url') as HTMLInputElement | null;
      const val = (input?.value || '').trim();
      if (val && !val.startsWith('https://') && !val.startsWith('http://')) {
        showToast(tr('URL должен начинаться с https:// или http://', 'URL must start with https:// or http://'), true);
        return;
      }
      void updateGeneralSettings({ calendar_url: val || 'https://calendar.google.com/calendar/u/0/r' })
        .then((updated) => {
          config = updated;
          renderAll();
          showToast(tr('URL календаря сохранён', 'Calendar URL saved'));
        })
        .catch((err) => showToast(String(err), true));
      return;
    }

    if (target.closest('#btn-st-reset-cal-url')) {
      void updateGeneralSettings({ calendar_url: 'https://calendar.google.com/calendar/u/0/r' })
        .then((updated) => {
          config = updated;
          renderAll();
          showToast(tr('URL сброшен на Google Calendar', 'URL reset to Google Calendar'));
        })
        .catch((err) => showToast(String(err), true));
      return;
    }

    if (target.closest('#btn-st-floating')) {
      const cur = config.island_position || { anchor: 'center', offset_x: 0, offset_y: 0 };
      const nextFloating = !cur.floating;
      void updateGeneralSettings({
        island_position: {
          ...cur,
          floating: nextFloating,
          float_x: nextFloating ? cur.float_x ?? null : null,
          float_y: nextFloating ? cur.float_y ?? null : null,
          expand_up: nextFloating ? Boolean(cur.expand_up) : false,
        },
      })
        .then((updated) => {
          config = updated;
          renderAll();
          showToast(
            nextFloating
              ? tr('Плавающий режим включён — тяните пилюлю мышкой', 'Floating mode enabled — drag the pill anywhere')
              : tr('Плавающий режим выключен', 'Floating mode disabled'),
          );
        })
        .catch((err) => showToast(String(err), true));
      return;
    }

    const posAnchorBtn = target.closest<HTMLButtonElement>('[data-st-pos-anchor]');
    if (posAnchorBtn && posAnchorBtn.dataset.stPosAnchor) {
      const cur = config.island_position || { anchor: 'center', offset_x: 0, offset_y: 0 };
      void updateGeneralSettings({
        island_position: {
          ...cur,
          anchor: posAnchorBtn.dataset.stPosAnchor,
          float_x: null,
          float_y: null,
          expand_up: false,
        },
      })
        .then((updated) => {
          config = updated;
          renderAll();
          showToast(tr('Привязка острова обновлена', 'Island anchor updated'));
        })
        .catch((err) => showToast(String(err), true));
      return;
    }

    // --- Конструктор Вкладок ---
    const saveBuilderTabs = (mutator: (tabs: TabsConfig) => void, msg?: string): void => {
      const cur: TabsConfig = {
        order: config.tabs?.order?.length ? [...config.tabs.order] : [...DEFAULT_TABS_CONFIG.order],
        hidden_tabs: [...(config.tabs?.hidden_tabs || [])],
        home_widgets: Array.isArray(config.tabs?.home_widgets)
          ? config.tabs!.home_widgets.map((w) => ({ ...w, settings: { ...(w.settings || {}) } }))
          : DEFAULT_TABS_CONFIG.home_widgets.map((w) => ({ ...w, settings: { ...(w.settings || {}) } })),
        custom_tabs: (config.tabs?.custom_tabs || []).map((ct) => ({
          ...ct,
          widgets: (ct.widgets || []).map((w) => ({ ...w, settings: { ...(w.settings || {}) } })),
        })),
      };
      mutator(cur);
      void updateTabsConfig(cur)
        .then((updated) => {
          config = updated;
          renderAll();
          if (msg) showToast(msg);
        })
        .catch((err) => showToast(String(err), true));
    };

    const mutateTargetWidgets = (
      tabs: TabsConfig,
      mutator: (list: TabWidgetInstance[]) => TabWidgetInstance[],
    ): void => {
      if (builderTargetTab === 'home') {
        tabs.home_widgets = mutator(tabs.home_widgets);
      } else {
        tabs.custom_tabs = tabs.custom_tabs.map((ct) =>
          ct.id === builderTargetTab ? { ...ct, widgets: mutator(ct.widgets) } : ct,
        );
      }
    };

    const tbToggle = target.closest<HTMLButtonElement>('[data-tb-toggle]');
    if (tbToggle && tbToggle.dataset.tbToggle) {
      const id = tbToggle.dataset.tbToggle;
      saveBuilderTabs((tabs) => {
        if (tabs.hidden_tabs.includes(id)) {
          tabs.hidden_tabs = tabs.hidden_tabs.filter((x) => x !== id);
        } else {
          tabs.hidden_tabs.push(id);
        }
      }, tr('Видимость вкладок обновлена', 'Tab visibility updated'));
      return;
    }

    const tbMove = target.closest<HTMLButtonElement>('[data-tb-move]');
    if (tbMove && tbMove.dataset.tbMove) {
      const [dir, id] = tbMove.dataset.tbMove.split(':');
      saveBuilderTabs((tabs) => {
        const idx = tabs.order.indexOf(id);
        if (idx === -1) return;
        const swapIdx = dir === 'up' ? idx - 1 : idx + 1;
        if (swapIdx < 0 || swapIdx >= tabs.order.length) return;
        const tmp = tabs.order[idx];
        tabs.order[idx] = tabs.order[swapIdx];
        tabs.order[swapIdx] = tmp;
      }, tr('Порядок вкладок обновлён', 'Tab order updated'));
      return;
    }

    const tbFocus = target.closest<HTMLButtonElement>('[data-tb-focus]');
    if (tbFocus && tbFocus.dataset.tbFocus) {
      builderTargetTab = tbFocus.dataset.tbFocus;
      renderAll();
      document.getElementById('tb-editor-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    const tbDelete = target.closest<HTMLButtonElement>('[data-tb-delete]');
    if (tbDelete && tbDelete.dataset.tbDelete) {
      const delId = tbDelete.dataset.tbDelete;
      if (builderTargetTab === delId) builderTargetTab = 'home';
      saveBuilderTabs((tabs) => {
        tabs.custom_tabs = tabs.custom_tabs.filter((c) => c.id !== delId);
        tabs.order = tabs.order.filter((id) => id !== delId);
        tabs.hidden_tabs = tabs.hidden_tabs.filter((id) => id !== delId);
      }, tr('Вкладка удалена', 'Tab deleted'));
      return;
    }

    const tbNewIconBtn = target.closest<HTMLButtonElement>('[data-tb-new-icon]');
    if (tbNewIconBtn && tbNewIconBtn.dataset.tbNewIcon) {
      builderNewTabIcon = tbNewIconBtn.dataset.tbNewIcon;
      renderAll();
      return;
    }

    if (target.closest('#btn-tb-create-tab')) {
      const label = builderNewTabName.trim() || tr('Моя вкладка', 'My Tab');
      const newId = `custom_${Date.now().toString(36)}`;
      builderNewTabName = '';
      builderTargetTab = newId;
      saveBuilderTabs((tabs) => {
        tabs.custom_tabs.push({
          id: newId,
          label,
          icon: builderNewTabIcon,
          widgets: [],
        });
        tabs.order.push(newId);
      }, `${tr('Создана вкладка', 'Created tab')} «${label}»`);
      return;
    }

    const tbTargetBtn = target.closest<HTMLButtonElement>('[data-tb-target]');
    if (tbTargetBtn && tbTargetBtn.dataset.tbTarget) {
      builderTargetTab = tbTargetBtn.dataset.tbTarget;
      renderAll();
      return;
    }

    const tbEditIcon = target.closest<HTMLButtonElement>('[data-tb-edit-icon]');
    if (tbEditIcon && tbEditIcon.dataset.tbEditIcon) {
      const nextIcon = tbEditIcon.dataset.tbEditIcon;
      saveBuilderTabs((tabs) => {
        tabs.custom_tabs = tabs.custom_tabs.map((ct) =>
          ct.id === builderTargetTab ? { ...ct, icon: nextIcon } : ct,
        );
      }, tr('Иконка вкладки обновлена', 'Tab icon updated'));
      return;
    }

    if (target.closest('#btn-tb-reset-home')) {
      saveBuilderTabs((tabs) => {
        tabs.home_widgets = DEFAULT_TABS_CONFIG.home_widgets.map((w) => ({
          ...w,
          settings: { ...(w.settings || {}) },
        }));
      }, tr('«Главная» сброшена к стандартной', 'Home tab reset to default'));
      return;
    }

    const wgAddBtn = target.closest<HTMLButtonElement>('[data-wg-add-kind]');
    if (wgAddBtn && wgAddBtn.dataset.wgAddKind) {
      const kind = wgAddBtn.dataset.wgAddKind as TabWidgetKind;
      const meta = getWidgetCatalog().find((c) => c.kind === kind);
      const dims = getDefaultWidgetDimensions(kind);
      const curList =
        builderTargetTab === 'home'
          ? Array.isArray(config.tabs?.home_widgets)
            ? config.tabs!.home_widgets
            : DEFAULT_TABS_CONFIG.home_widgets
          : config.tabs?.custom_tabs.find((ct) => ct.id === builderTargetTab)?.widgets || [];

      const baseCandidate: TabWidgetInstance = {
        id: `wg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        kind,
        span: dims.cols === 2 ? 'full' : 'half',
        rows: dims.rows,
        title: '',
        settings: kind === 'shortcuts_dock' ? { mode: 'custom', items: [] } : {},
      };
      let chosenCandidate: TabWidgetInstance | null = null;
      if (canAddWidgetToGrid(curList, baseCandidate)) {
        chosenCandidate = baseCandidate;
      } else {
        const compactCandidate: TabWidgetInstance = { ...baseCandidate, span: 'half', rows: 1 };
        if (canAddWidgetToGrid(curList, compactCandidate)) {
          chosenCandidate = compactCandidate;
        }
      }

      if (!chosenCandidate) {
        showToast(tr('Сетка заполнена (макс. 2×4). Удалите или сожмите один из блоков.', 'Grid is full (max 2×4). Remove or shrink a widget.'), true);
        return;
      }

      const finalWidget = chosenCandidate;
      saveBuilderTabs((tabs) => {
        mutateTargetWidgets(tabs, (list) => [...list, finalWidget]);
      }, `${tr('Добавлен блок', 'Added widget')} «${meta?.label || kind}»`);
      return;
    }

    const wgSpanBtn = target.closest<HTMLButtonElement>('[data-wg-span-toggle]');
    if (wgSpanBtn && wgSpanBtn.dataset.wgSpanToggle) {
      const wid = wgSpanBtn.dataset.wgSpanToggle;
      const curList =
        builderTargetTab === 'home'
          ? Array.isArray(config.tabs?.home_widgets)
            ? config.tabs!.home_widgets
            : DEFAULT_TABS_CONFIG.home_widgets
          : config.tabs?.custom_tabs.find((ct) => ct.id === builderTargetTab)?.widgets || [];
      const found = curList.find((w) => w.id === wid);
      if (found) {
        const nextCols: 1 | 2 = getWidgetCols(found) === 2 ? 1 : 2;
        const curRows = getWidgetRows(found);
        if (!canResizeWidgetInGrid(curList, wid, nextCols, curRows)) {
          showToast(tr('Не помещается по ширине в сетке 2×4 — освободите место', 'Does not fit width in 2×4 grid — free up space'), true);
          return;
        }
        saveBuilderTabs((tabs) => {
          mutateTargetWidgets(tabs, (list) =>
            list.map((w) =>
              w.id === wid
                ? { ...w, span: nextCols === 2 ? 'full' : 'half', rows: curRows }
                : w,
            ),
          );
        });
      }
      return;
    }

    const wgRowsBtn = target.closest<HTMLButtonElement>('[data-wg-rows-step]');
    if (wgRowsBtn && wgRowsBtn.dataset.wgRowsStep) {
      const [dir, wid] = wgRowsBtn.dataset.wgRowsStep.split(':');
      const curList =
        builderTargetTab === 'home'
          ? Array.isArray(config.tabs?.home_widgets)
            ? config.tabs!.home_widgets
            : DEFAULT_TABS_CONFIG.home_widgets
          : config.tabs?.custom_tabs.find((ct) => ct.id === builderTargetTab)?.widgets || [];
      const found = curList.find((w) => w.id === wid);
      if (found) {
        const curCols = getWidgetCols(found);
        const curRows = getWidgetRows(found);
        const nextRows = Math.max(1, Math.min(4, dir === 'inc' ? curRows + 1 : curRows - 1));
        if (nextRows === curRows) return;
        if (!canResizeWidgetInGrid(curList, wid, curCols, nextRows)) {
          showToast(tr('Не помещается по высоте (макс. сетка 2×4)', 'Does not fit height (max 2×4 grid)'), true);
          return;
        }
        saveBuilderTabs((tabs) => {
          mutateTargetWidgets(tabs, (list) =>
            list.map((w) => (w.id === wid ? { ...w, rows: nextRows } : w)),
          );
        });
      }
      return;
    }

    const wgRemoveBtn = target.closest<HTMLButtonElement>('[data-wg-remove]');
    if (wgRemoveBtn && wgRemoveBtn.dataset.wgRemove) {
      const wid = wgRemoveBtn.dataset.wgRemove;
      saveBuilderTabs((tabs) => {
        mutateTargetWidgets(tabs, (list) => list.filter((w) => w.id !== wid));
      }, tr('Блок удалён', 'Widget removed'));
      return;
    }

    const wgTileBtn = target.closest<HTMLButtonElement>('[data-wg-tile-toggle]');
    if (wgTileBtn && wgTileBtn.dataset.wgTileToggle) {
      const [wid, tileId] = wgTileBtn.dataset.wgTileToggle.split(':') as [string, ActionTileId];
      saveBuilderTabs((tabs) => {
        mutateTargetWidgets(tabs, (list) =>
          list.map((w) => {
            if (w.id !== wid) return w;
            const cur = Array.isArray(w.settings?.tiles) && (w.settings!.tiles as string[]).length > 0
              ? [...(w.settings!.tiles as string[])]
              : getActionTileCatalog().map((t) => t.id);
            const next = cur.includes(tileId)
              ? cur.filter((x) => x !== tileId)
              : [...cur, tileId];
            if (next.length === 0) return w;
            return { ...w, settings: { ...(w.settings || {}), tiles: next } };
          }),
        );
      });
      return;
    }

    const wgDockModeBtn = target.closest<HTMLButtonElement>('[data-wg-dock-mode]');
    if (wgDockModeBtn && wgDockModeBtn.dataset.wgDockMode) {
      const [wid, mode] = wgDockModeBtn.dataset.wgDockMode.split(':');
      saveBuilderTabs((tabs) => {
        mutateTargetWidgets(tabs, (list) =>
          list.map((w) =>
            w.id === wid ? { ...w, settings: { ...(w.settings || {}), mode } } : w,
          ),
        );
      });
      return;
    }

    const wgDockDelBtn = target.closest<HTMLButtonElement>('[data-wg-dock-del]');
    if (wgDockDelBtn && wgDockDelBtn.dataset.wgDockDel) {
      const [wid, scId] = wgDockDelBtn.dataset.wgDockDel.split(':');
      saveBuilderTabs((tabs) => {
        mutateTargetWidgets(tabs, (list) =>
          list.map((w) => {
            if (w.id !== wid) return w;
            const items = Array.isArray(w.settings?.items)
              ? (w.settings!.items as AppShortcut[])
              : [];
            return {
              ...w,
              settings: { ...(w.settings || {}), items: items.filter((s) => s.id !== scId) },
            };
          }),
        );
      });
      return;
    }

    const wgDockAddBtn = target.closest<HTMLButtonElement>('[data-wg-dock-add]');
    if (wgDockAddBtn && wgDockAddBtn.dataset.wgDockAdd) {
      const wid = wgDockAddBtn.dataset.wgDockAdd;
      void pickCustomShortcutEntry().then((added) => {
        if (!added) return;
        saveBuilderTabs((tabs) => {
          mutateTargetWidgets(tabs, (list) =>
            list.map((w) => {
              if (w.id !== wid) return w;
              const items = Array.isArray(w.settings?.items)
                ? (w.settings!.items as AppShortcut[])
                : [];
              if (items.some((s) => s.path.toLowerCase() === added.path.toLowerCase())) {
                return w;
              }
              return {
                ...w,
                settings: { ...(w.settings || {}), mode: 'custom', items: [...items, added] },
              };
            }),
          );
        }, `${tr('Добавлен ярлык', 'Shortcut added')} «${added.name}»`);
      });
      return;
    }

    const wgNotePickBtn = target.closest<HTMLButtonElement>('[data-wg-note-pick]');
    if (wgNotePickBtn && wgNotePickBtn.dataset.wgNotePick !== undefined) {
      const sep = wgNotePickBtn.dataset.wgNotePick.indexOf(':');
      const wid = wgNotePickBtn.dataset.wgNotePick.slice(0, sep);
      const noteId = wgNotePickBtn.dataset.wgNotePick.slice(sep + 1);
      saveBuilderTabs((tabs) => {
        mutateTargetWidgets(tabs, (list) =>
          list.map((w) =>
            w.id === wid ? { ...w, settings: { ...(w.settings || {}), note_id: noteId } } : w,
          ),
        );
      });
      return;
    }

    if (target.closest('#btn-st-refresh-monitors')) {
      void listMonitors().then((list) => {
        monitors = list;
        renderAll();
        showToast(`${tr('Найдено мониторов', 'Monitors found')}: ${list.length}`);
      });
      return;
    }

    const monBtn = target.closest<HTMLButtonElement>('[data-st-monitor]');
    if (monBtn && monBtn.dataset.stMonitor !== undefined) {
      const nextMon = monBtn.dataset.stMonitor;
      void updateGeneralSettings({ preferred_monitor: nextMon })
        .then((updated) => {
          config = updated;
          renderAll();
          showToast(
            nextMon
              ? tr('Монитор острова обновлён', 'Target display updated')
              : tr('Выбран основной монитор', 'Primary display selected'),
          );
        })
        .catch((err) => showToast(String(err), true));
      return;
    }

    const themeBtn = target.closest<HTMLButtonElement>('[data-st-theme]');
    if (themeBtn && themeBtn.dataset.stTheme) {
      void updateGeneralSettings({ theme: themeBtn.dataset.stTheme }).then((updated) => {
        config = updated;
        renderAll();
        showToast(tr('Тема обновлена', 'Theme updated'));
      });
      return;
    }

    const accentBtn = target.closest<HTMLButtonElement>('[data-st-accent]');
    if (accentBtn && accentBtn.dataset.stAccent) {
      void updateGeneralSettings({ accent_color: accentBtn.dataset.stAccent }).then((updated) => {
        config = updated;
        applyAccent();
        renderAll();
        showToast(tr('Акцентный цвет обновлён', 'Accent color updated'));
      });
      return;
    }

    if (target.closest('#btn-st-music-pulse')) {
      void updateGeneralSettings({ music_pulse: !config.music_pulse }).then((updated) => {
        config = updated;
        renderAll();
        showToast(
          updated.music_pulse
            ? tr('Пульсация в такт музыке включена', 'Music pulse enabled')
            : tr('Пульсация отключена', 'Music pulse disabled'),
        );
      });
      return;
    }

    const seasonalBtn = target.closest<HTMLButtonElement>('[data-st-seasonal]');
    if (seasonalBtn && seasonalBtn.dataset.stSeasonal) {
      void updateGeneralSettings({ seasonal_mode: seasonalBtn.dataset.stSeasonal }).then((updated) => {
        config = updated;
        renderAll();
        showToast(tr('Сезонный режим обновлён', 'Seasonal mode updated'));
      });
      return;
    }

    const skinBtn = target.closest<HTMLButtonElement>('[data-st-skin]');
    if (skinBtn && skinBtn.dataset.stSkin) {
      void updateGeneralSettings({ pill_skin: skinBtn.dataset.stSkin }).then((updated) => {
        config = updated;
        renderAll();
        const found = getPillSkins().find((s) => s.id === updated.pill_skin);
        showToast(`${tr('Жилец пилюли', 'Pill dweller')}: ${found?.name ?? updated.pill_skin}`);
      });
      return;
    }

    if (target.closest('#btn-st-skin-color-auto')) {
      void updateGeneralSettings({ pill_skin_color: '' }).then((updated) => {
        config = updated;
        renderAll();
        showToast(tr('Цвет жильца: Авто', 'Dweller color: Auto'));
      });
      return;
    }

    const skinColorBtn = target.closest<HTMLButtonElement>('[data-st-skin-color]');
    if (skinColorBtn && skinColorBtn.dataset.stSkinColor) {
      const hex = skinColorBtn.dataset.stSkinColor;
      void updateGeneralSettings({ pill_skin_color: hex }).then((updated) => {
        config = updated;
        renderAll();
        const rgb = hexToRgb(hex);
        showToast(
          rgb
            ? `${tr('Цвет жильца', 'Dweller color')}: rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`
            : tr('Цвет жильца обновлён', 'Dweller color updated'),
        );
      });
      return;
    }

    if (target.closest('#btn-st-skin-rgb-apply')) {
      const codeInput = document.getElementById('input-st-skin-rgb') as HTMLInputElement | null;
      const parsed = parseColorInputToHex(codeInput?.value || '');
      if (!parsed) {
        showToast(tr('Введите RGB в формате 255, 140, 60 или rgb(255, 140, 60)', 'Enter RGB like 255, 140, 60 or rgb(255, 140, 60)'), true);
        return;
      }
      void updateGeneralSettings({ pill_skin_color: parsed }).then((updated) => {
        config = updated;
        renderAll();
        const rgb = hexToRgb(parsed);
        showToast(
          rgb
            ? `${tr('Цвет жильца', 'Dweller color')}: rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`
            : tr('Цвет жильца обновлён', 'Dweller color updated'),
        );
      });
      return;
    }

    const pillBtn = target.closest<HTMLButtonElement>('[data-st-pill]');
    if (pillBtn && pillBtn.dataset.stPill) {
      const key = pillBtn.dataset.stPill as keyof Omit<PillWidgetsConfig, 'metrics_interval_ms' | 'currency_pair'>;
      const nextPill = { ...config.pill, [key]: !config.pill[key] };
      void updatePillConfig(nextPill).then((updated) => {
        config = updated;
        renderAll();
        showToast(tr('Пилюля обновлена', 'Pill settings updated'));
      });
      return;
    }

    const pillPairBtn = target.closest<HTMLButtonElement>('[data-st-pill-pair]');
    if (pillPairBtn && pillPairBtn.dataset.stPillPair) {
      const nextPill = { ...config.pill, currency_pair: pillPairBtn.dataset.stPillPair };
      void updatePillConfig(nextPill).then((updated) => {
        config = updated;
        renderAll();
        showToast(`${tr('Пара для пилюли', 'Ticker pair')}: ${pillPairBtn.dataset.stPillPair}`);
      });
      return;
    }

    if (target.closest('#btn-st-weather-auto')) {
      const nextWeather = {
        ...config.weather,
        auto_location: !config.weather.auto_location,
      };
      void updateWeatherConfig(nextWeather).then((updated) => {
        config = updated;
        renderAll();
        showToast(tr('Настройки погоды сохранены', 'Weather settings saved'));
      });
      return;
    }

    const cityBtn = target.closest<HTMLButtonElement>('[data-st-city-idx]');
    if (cityBtn) {
      const idx = Number(cityBtn.dataset.stCityIdx ?? '-1');
      const city = cityResults[idx];
      if (city) {
        cityQuery = '';
        cityResults = [];
        void updateWeatherConfig({
          ...config.weather,
          auto_location: false,
          manual_city: city.name,
          manual_lat: city.latitude,
          manual_lon: city.longitude,
        }).then((updated) => {
          config = updated;
          renderAll();
          showToast(`${tr('Город', 'City')}: ${city.name}`);
        });
      }
      return;
    }

    if (target.closest('#btn-st-add-shortcut')) {
      void pickAndAddShortcut().then(async (added) => {
        if (added) {
          shortcuts = await getShortcuts();
          renderAll();
          showToast(`${tr('Добавлен ярлык', 'Shortcut added')}: ${added.name}`);
        }
      });
      return;
    }

    const delScBtn = target.closest<HTMLButtonElement>('[data-st-del-shortcut]');
    if (delScBtn && delScBtn.dataset.stDelShortcut) {
      void removeShortcut(delScBtn.dataset.stDelShortcut).then((updated) => {
        shortcuts = updated;
        renderAll();
        showToast(tr('Ярлык удалён', 'Shortcut removed'));
      });
      return;
    }

    if (target.closest('#btn-st-gemini-get-key')) {
      void openExternalTarget('https://aistudio.google.com/apikey').catch((err) =>
        showToast(String(err), true),
      );
      return;
    }

    if (target.closest('#btn-st-gemini-eye')) {
      const inp = document.getElementById('input-st-gemini-key') as HTMLInputElement | null;
      const draftKey = inp ? inp.value : (config.chat.gemini_api_key || '');
      geminiKeyVisible = !geminiKeyVisible;
      renderAll();
      const restored = document.getElementById('input-st-gemini-key') as HTMLInputElement | null;
      if (restored) restored.value = draftKey;
      return;
    }

    if (target.closest('#btn-st-gemini-save')) {
      const inp = document.getElementById('input-st-gemini-key') as HTMLInputElement | null;
      const key = inp?.value.trim() ?? '';
      void updateChatConfig({
        ...config.chat,
        gemini_api_key: key,
      })
        .then((updated) => {
          config = updated;
          renderAll();
          showToast(key ? tr('API-ключ Gemini сохранён', 'Gemini API key saved') : tr('API-ключ Gemini очищен', 'Gemini API key cleared'));
        })
        .catch((err) => showToast(String(err), true));
      return;
    }

    if (target.closest('#btn-st-gemini-clear')) {
      void updateChatConfig({
        ...config.chat,
        gemini_api_key: '',
      })
        .then((updated) => {
          config = updated;
          renderAll();
          showToast(tr('API-ключ Gemini удалён', 'Gemini API key removed'));
        })
        .catch((err) => showToast(String(err), true));
      return;
    }

    if (target.closest('#btn-st-gemini-fetch-models')) {
      geminiModelsBusy = true;
      renderAll();
      void geminiListModels()
        .then((models) => {
          geminiModelsList = models;
          showToast(`${tr('Найдено моделей', 'Models found')}: ${models.length}`);
        })
        .catch((err) => showToast(String(err), true))
        .finally(() => {
          geminiModelsBusy = false;
          renderAll();
        });
      return;
    }

    if (target.closest('#btn-st-gemini-model-save')) {
      const inp = document.getElementById('input-st-gemini-model') as HTMLInputElement | null;
      const model = inp?.value.trim() ?? '';
      if (!model) {
        showToast(tr('Введите ID модели', 'Enter model ID'), true);
        return;
      }
      void updateChatConfig({
        ...config.chat,
        gemini_model: model,
      })
        .then((updated) => {
          config = updated;
          renderAll();
          showToast(`${tr('Модель', 'Model')}: ${model}`);
        })
        .catch((err) => showToast(String(err), true));
      return;
    }

    const geminiModelBtn = target.closest<HTMLButtonElement>('[data-st-gemini-model]');
    if (geminiModelBtn && geminiModelBtn.dataset.stGeminiModel) {
      const model = geminiModelBtn.dataset.stGeminiModel;
      void updateChatConfig({
        ...config.chat,
        gemini_model: model,
      })
        .then((updated) => {
          config = updated;
          renderAll();
          showToast(`${tr('Модель', 'Model')}: ${model}`);
        })
        .catch((err) => showToast(String(err), true));
      return;
    }

    if (target.closest('#btn-st-add-chat')) {
      const nameInput = document.getElementById('input-st-chat-name') as HTMLInputElement | null;
      const urlInput = document.getElementById('input-st-chat-url') as HTMLInputElement | null;
      const name = nameInput?.value.trim() ?? '';
      let url = urlInput?.value.trim() ?? '';
      if (!name || !url) {
        showToast(tr('Укажите название и URL провайдера', 'Enter provider name and URL'), true);
        return;
      }
      if (!/^https?:\/\//i.test(url)) {
        url = `https://${url}`;
      }
      const id =
        name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || `chat-${Date.now()}`;
      const uniqueId = config.chat.providers.some((p) => p.id === id)
        ? `${id}-${Date.now().toString(36).slice(-3)}`
        : id;
      const nextChat = {
        ...config.chat,
        providers: [...config.chat.providers, { id: uniqueId, name, url }],
      };
      void updateChatConfig(nextChat).then((updated) => {
        config = updated;
        renderAll();
        showToast(`${tr('Провайдер', 'Provider')} «${name}» ${tr('добавлен', 'added')}`);
      });
      return;
    }

    const delChatBtn = target.closest<HTMLButtonElement>('[data-st-del-chat]');
    if (delChatBtn && delChatBtn.dataset.stDelChat) {
      const id = delChatBtn.dataset.stDelChat;
      const remaining = config.chat.providers.filter((p) => p.id !== id);
      if (remaining.length === 0) return;
      const nextActive =
        config.chat.active_provider_id === id
          ? remaining[0].id
          : config.chat.active_provider_id;
      void updateChatConfig({
        ...config.chat,
        providers: remaining,
        active_provider_id: nextActive,
      }).then(
        (updated) => {
          config = updated;
          renderAll();
          showToast(tr('Провайдер удалён', 'Provider removed'));
        },
      );
      return;
    }

    if (target.closest('#btn-st-reset-chat')) {
      void updateChatConfig({
        ...config.chat,
        providers: DEFAULT_CHAT_PROVIDERS,
        active_provider_id: 'chatgpt',
      }).then((updated) => {
        config = updated;
        renderAll();
        showToast(tr('Провайдеры чата сброшены', 'Chat providers reset'));
      });
      return;
    }

    if (target.closest('#btn-st-clip-notif')) {
      void updateClipboardConfig({
        ...config.clipboard,
        show_copy_notification: !config.clipboard.show_copy_notification,
      }).then((updated) => {
        config = updated;
        renderAll();
        showToast(tr('Настройки буфера сохранены', 'Clipboard settings saved'));
      });
      return;
    }

    if (target.closest('#btn-st-add-proc')) {
      const input = document.getElementById('input-st-proc') as HTMLInputElement | null;
      const proc = input?.value.trim() ?? '';
      if (!proc) return;
      const exists = config.clipboard.excluded_processes.some(
        (p) => p.toLowerCase() === proc.toLowerCase(),
      );
      if (exists) {
        showToast(tr('Процесс уже в списке', 'Process is already excluded'), true);
        return;
      }
      void updateClipboardConfig({
        ...config.clipboard,
        excluded_processes: [...config.clipboard.excluded_processes, proc],
      }).then((updated) => {
        config = updated;
        renderAll();
        showToast(`${tr('Исключён', 'Excluded')}: ${proc}`);
      });
      return;
    }

    const delProcBtn = target.closest<HTMLButtonElement>('[data-st-del-proc]');
    if (delProcBtn && delProcBtn.dataset.stDelProc) {
      const proc = delProcBtn.dataset.stDelProc;
      void updateClipboardConfig({
        ...config.clipboard,
        excluded_processes: config.clipboard.excluded_processes.filter((p) => p !== proc),
      }).then((updated) => {
        config = updated;
        renderAll();
        showToast(`${tr('Удалён из исключений', 'Removed exclusion')}: ${proc}`);
      });
      return;
    }

    const hkCommandBtn = target.closest<HTMLButtonElement>('[data-st-hk-command]');
    if (hkCommandBtn && hkCommandBtn.dataset.stHkCommand) {
      void updateGeneralSettings({ command_hotkey: hkCommandBtn.dataset.stHkCommand })
        .then((updated) => {
          config = updated;
          renderAll();
          showToast(`${tr('Хоткей командной строки', 'Command palette hotkey')}: ${updated.command_hotkey}`);
        })
        .catch((err) => showToast(String(err), true));
      return;
    }

    const hkToggleBtn = target.closest<HTMLButtonElement>('[data-st-hk-toggle]');
    if (hkToggleBtn && hkToggleBtn.dataset.stHkToggle) {
      void updateGeneralSettings({ toggle_island_hotkey: hkToggleBtn.dataset.stHkToggle })
        .then((updated) => {
          config = updated;
          renderAll();
          showToast(`${tr('Хоткей острова', 'Island hotkey')}: ${updated.toggle_island_hotkey}`);
        })
        .catch((err) => showToast(String(err), true));
      return;
    }

    const hkRegionBtn = target.closest<HTMLButtonElement>('[data-st-hk-region]');
    if (hkRegionBtn && hkRegionBtn.dataset.stHkRegion) {
      void updateGeneralSettings({ region_hotkey: hkRegionBtn.dataset.stHkRegion })
        .then((updated) => {
          config = updated;
          renderAll();
          showToast(`${tr('Хоткей области', 'Region hotkey')}: ${updated.screenshot.region_hotkey}`);
        })
        .catch((err) => showToast(String(err), true));
      return;
    }

    const hkLayoutBtn = target.closest<HTMLButtonElement>('[data-st-hk-layout]');
    if (hkLayoutBtn && hkLayoutBtn.dataset.stHkLayout) {
      void updateGeneralSettings({ layout_fix_hotkey: hkLayoutBtn.dataset.stHkLayout })
        .then((updated) => {
          config = updated;
          renderAll();
          showToast(`${tr('Хоткей раскладки', 'Layout hotkey')}: ${updated.layout_fix_hotkey}`);
        })
        .catch((err) => showToast(String(err), true));
      return;
    }

    const hkVoiceBtn = target.closest<HTMLButtonElement>('[data-st-hk-voice]');
    if (hkVoiceBtn && hkVoiceBtn.dataset.stHkVoice) {
      void updateGeneralSettings({ voice_hotkey: hkVoiceBtn.dataset.stHkVoice })
        .then((updated) => {
          config = updated;
          renderAll();
          showToast(`${tr('Хоткей диктовки', 'Voice hotkey')}: ${updated.voice_hotkey}`);
        })
        .catch((err) => showToast(String(err), true));
    }
  });

  app.addEventListener('input', (event) => {
    const el = event.target as HTMLInputElement;

    if (el.id === 'input-tb-new-label') {
      builderNewTabName = el.value;
      return;
    }
    if (el.id === 'sl-pos-offset-x') {
      const val = Number(el.value);
      const v = document.getElementById('val-pos-offset-x');
      if (v) v.textContent = `${val > 0 ? `+${val}` : val} px`;
      return;
    }
    if (el.id === 'sl-pos-offset-y') {
      const v = document.getElementById('val-pos-offset-y');
      if (v) v.textContent = `${el.value} px`;
      return;
    }
    if (el.id === 'input-st-accent-color') {
      document.documentElement.style.setProperty('--st-accent', el.value);
      return;
    }
    if (el.id === 'sl-pill-scale') {
      const v = document.getElementById('val-pill-scale');
      if (v) v.textContent = `${el.value}%`;
      return;
    }
    if (el.id === 'sl-anim-speed') {
      const v = document.getElementById('val-anim-speed');
      if (v) v.textContent = `${(Number(el.value) / 100).toFixed(1)}×`;
      return;
    }
    if (el.id === 'sl-expand-delay') {
      const v = document.getElementById('val-expand-delay');
      if (v) v.textContent = `${el.value} ${tr('мс', 'ms')}`;
      return;
    }
    if (el.id === 'sl-collapse-delay') {
      const v = document.getElementById('val-collapse-delay');
      if (v) v.textContent = `${el.value} ${tr('мс', 'ms')}`;
      return;
    }
    if (el.id === 'sl-metrics-interval') {
      const v = document.getElementById('val-metrics-interval');
      if (v) v.textContent = `${(Number(el.value) / 1000).toFixed(2)} ${tr('с', 's')}`;
      return;
    }
    if (el.id === 'sl-weather-interval') {
      const v = document.getElementById('val-weather-interval');
      if (v) v.textContent = `${el.value} ${tr('мин', 'min')}`;
      return;
    }
    if (el.id === 'sl-clip-limit') {
      const v = document.getElementById('val-clip-limit');
      if (v) v.textContent = el.value;
      return;
    }

    if (el.id === 'input-st-skin-r' || el.id === 'input-st-skin-g' || el.id === 'input-st-skin-b') {
      const rEl = document.getElementById('input-st-skin-r') as HTMLInputElement | null;
      const gEl = document.getElementById('input-st-skin-g') as HTMLInputElement | null;
      const bEl = document.getElementById('input-st-skin-b') as HTMLInputElement | null;
      const r = Math.max(0, Math.min(255, Math.round(Number(rEl?.value || 0))));
      const g = Math.max(0, Math.min(255, Math.round(Number(gEl?.value || 0))));
      const b = Math.max(0, Math.min(255, Math.round(Number(bEl?.value || 0))));
      const hex = rgbToHex(r, g, b);
      const preview = document.getElementById('st-skin-rgb-preview');
      if (preview) preview.style.background = hex;
      const codeInput = document.getElementById('input-st-skin-rgb') as HTMLInputElement | null;
      if (codeInput) codeInput.value = `rgb(${r}, ${g}, ${b})`;
      return;
    }

    if (el.id === 'input-st-city') {
      cityQuery = el.value;
      if (citySearchTimer !== null) window.clearTimeout(citySearchTimer);
      const q = cityQuery.trim();
      if (q.length < 2) {
        cityResults = [];
        renderAll(true);
        return;
      }
      citySearchTimer = window.setTimeout(() => {
        citySearchTimer = null;
        void searchWeatherCities(q)
          .then((res) => {
            if (cityQuery.trim() === q) {
              cityResults = res;
              renderAll(true);
            }
          })
          .catch(() => {
            cityResults = [];
            renderAll(true);
          });
      }, 320);
    }
  });

  app.addEventListener('change', (event) => {
    const el = event.target as HTMLInputElement;

    if (el.id === 'sl-pos-offset-x') {
      const cur = config.island_position || { anchor: 'center', offset_x: 0, offset_y: 0 };
      void updateGeneralSettings({
        island_position: {
          ...cur,
          offset_x: Number(el.value),
          float_x: null,
          float_y: null,
          expand_up: false,
        },
      }).then((updated) => {
        config = updated;
        showToast(tr('Горизонтальный сдвиг применён', 'Horizontal offset applied'));
      });
      return;
    }
    if (el.id === 'sl-pos-offset-y') {
      const cur = config.island_position || { anchor: 'center', offset_x: 0, offset_y: 0 };
      void updateGeneralSettings({
        island_position: {
          ...cur,
          offset_y: Number(el.value),
          float_x: null,
          float_y: null,
          expand_up: false,
        },
      }).then((updated) => {
        config = updated;
        showToast(tr('Отступ сверху применён', 'Top margin applied'));
      });
      return;
    }
    if (el.id === 'input-tb-rename-label') {
      const nextLabel = el.value.trim() || tr('Моя вкладка', 'My Tab');
      const cur: TabsConfig = {
        order: config.tabs?.order?.length ? [...config.tabs.order] : [...DEFAULT_TABS_CONFIG.order],
        hidden_tabs: [...(config.tabs?.hidden_tabs || [])],
        home_widgets: config.tabs?.home_widgets || DEFAULT_TABS_CONFIG.home_widgets,
        custom_tabs: (config.tabs?.custom_tabs || []).map((ct) =>
          ct.id === builderTargetTab ? { ...ct, label: nextLabel } : ct,
        ),
      };
      void updateTabsConfig(cur).then((updated) => {
        config = updated;
        renderAll();
        showToast(tr('Название вкладки обновлено', 'Tab name updated'));
      });
      return;
    }
    if (el.id === 'input-st-accent-color') {
      void updateGeneralSettings({ accent_color: el.value }).then((updated) => {
        config = updated;
        applyAccent();
        showToast(tr('Акцентный цвет обновлён', 'Accent color updated'));
      });
      return;
    }
    if (el.id === 'input-st-skin-color-picker') {
      const hex = el.value.toLowerCase();
      void updateGeneralSettings({ pill_skin_color: hex }).then((updated) => {
        config = updated;
        renderAll();
        const rgb = hexToRgb(hex);
        showToast(
          rgb
            ? `${tr('Цвет жильца', 'Dweller color')}: rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`
            : tr('Цвет жильца обновлён', 'Dweller color updated'),
        );
      });
      return;
    }
    if (el.id === 'input-st-skin-r' || el.id === 'input-st-skin-g' || el.id === 'input-st-skin-b') {
      const rEl = document.getElementById('input-st-skin-r') as HTMLInputElement | null;
      const gEl = document.getElementById('input-st-skin-g') as HTMLInputElement | null;
      const bEl = document.getElementById('input-st-skin-b') as HTMLInputElement | null;
      const r = Math.max(0, Math.min(255, Math.round(Number(rEl?.value || 0))));
      const g = Math.max(0, Math.min(255, Math.round(Number(gEl?.value || 0))));
      const b = Math.max(0, Math.min(255, Math.round(Number(bEl?.value || 0))));
      const hex = rgbToHex(r, g, b);
      void updateGeneralSettings({ pill_skin_color: hex }).then((updated) => {
        config = updated;
        renderAll();
        showToast(`${tr('Цвет жильца', 'Dweller color')}: rgb(${r}, ${g}, ${b})`);
      });
      return;
    }
    if (el.id === 'sl-pill-scale') {
      void updateGeneralSettings({ pill_scale: Number(el.value) / 100 }).then((updated) => {
        config = updated;
        showToast(tr('Масштаб пилюли обновлён', 'Pill scale updated'));
      });
      return;
    }
    if (el.id === 'sl-anim-speed') {
      void updateGeneralSettings({ animation_speed: Number(el.value) / 100 }).then((updated) => {
        config = updated;
        showToast(tr('Скорость анимаций обновлена', 'Animation speed updated'));
      });
      return;
    }
    if (el.id === 'sl-expand-delay') {
      void updateGeneralSettings({ expand_delay_ms: Number(el.value) }).then((updated) => {
        config = updated;
        showToast(tr('Задержка раскрытия сохранена', 'Expand delay saved'));
      });
      return;
    }
    if (el.id === 'sl-collapse-delay') {
      void updateGeneralSettings({ collapse_delay_ms: Number(el.value) }).then((updated) => {
        config = updated;
        showToast(tr('Задержка схлопывания сохранена', 'Collapse delay saved'));
      });
      return;
    }
    if (el.id === 'sl-metrics-interval') {
      void updatePillConfig({
        ...config.pill,
        metrics_interval_ms: Number(el.value),
      }).then((updated) => {
        config = updated;
        showToast(tr('Интервал метрик обновлён', 'Metrics interval updated'));
      });
      return;
    }
    if (el.id === 'sl-weather-interval') {
      void updateWeatherConfig({
        ...config.weather,
        refresh_interval_min: Number(el.value),
      }).then((updated) => {
        config = updated;
        showToast(tr('Период погоды обновлён', 'Weather interval updated'));
      });
      return;
    }
    if (el.id === 'sl-clip-limit') {
      void updateClipboardConfig({
        ...config.clipboard,
        max_items: Number(el.value),
      }).then((updated) => {
        config = updated;
        showToast(`${tr('Лимит буфера', 'History limit')}: ${updated.clipboard.max_items}`);
      });
    }
  });

  app.addEventListener('keydown', (event) => {
    const el = event.target as HTMLInputElement;
    if (el.id === 'input-tb-new-label' && event.key === 'Enter') {
      event.preventDefault();
      document.getElementById('btn-tb-create-tab')?.click();
      return;
    }
    if (el.id === 'input-st-skin-rgb' && event.key === 'Enter') {
      event.preventDefault();
      const parsed = parseColorInputToHex(el.value || '');
      if (!parsed) {
        showToast(tr('Введите RGB в формате 255, 140, 60 или rgb(255, 140, 60)', 'Enter RGB like 255, 140, 60 or rgb(255, 140, 60)'), true);
        return;
      }
      void updateGeneralSettings({ pill_skin_color: parsed }).then((updated) => {
        config = updated;
        renderAll();
        const rgb = hexToRgb(parsed);
        showToast(
          rgb
            ? `${tr('Цвет жильца', 'Dweller color')}: rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`
            : tr('Цвет жильца обновлён', 'Dweller color updated'),
        );
      });
      return;
    }
    if (
      el.id !== 'input-st-hk-toggle' &&
      el.id !== 'input-st-hk-region' &&
      el.id !== 'input-st-hk-command' &&
      el.id !== 'input-st-hk-layout' &&
      el.id !== 'input-st-hk-voice'
    )
      return;

    event.preventDefault();
    event.stopPropagation();

    if (event.key === 'Escape') {
      el.blur();
      return;
    }

    const combo = captureHotkeyFromEvent(event);
    if (!combo) return;

    const payload =
      el.id === 'input-st-hk-toggle'
        ? { toggle_island_hotkey: combo }
        : el.id === 'input-st-hk-command'
          ? { command_hotkey: combo }
          : el.id === 'input-st-hk-layout'
            ? { layout_fix_hotkey: combo }
            : el.id === 'input-st-hk-voice'
              ? { voice_hotkey: combo }
              : { region_hotkey: combo };

    void updateGeneralSettings(payload)
      .then((updated) => {
        config = updated;
        renderAll();
        showToast(`${tr('Хоткей задан', 'Hotkey set')}: ${combo}`);
      })
      .catch((err) => showToast(String(err), true));
  });

  await listenConfigUpdated((updated) => {
    setLang(updated.language);
    config = updated;
    applyAccent();
    renderAll(activeSection === 'weather');
  });

  await listenShortcutsUpdated((updated) => {
    shortcuts = updated;
    if (activeSection === 'apps') renderAll();
  });

  await listenVisibilityChanged((hidden) => {
    islandHidden = hidden;
    if (activeSection === 'general') renderAll();
  });

  // Перетаскивание блоков мышкой прямо в 2-колоночной сетке Конструктора Вкладок
  let wgDragState: {
    card: HTMLElement;
    grid: HTMLElement;
    startX: number;
    startY: number;
    dragging: boolean;
    initialOrder: string[];
  } | null = null;

  app.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || activeSection !== 'builder') return;
    const rawTarget = event.target as HTMLElement;
    if (rawTarget.closest('button, input, textarea, select, a, label')) return;
    const card = rawTarget.closest<HTMLElement>('.tb-wg-row');
    const grid = card?.closest<HTMLElement>('.tb-widgets-grid');
    if (!card || !grid) return;

    const initialOrder = Array.from(grid.querySelectorAll<HTMLElement>('.tb-wg-row'))
      .map((el) => el.dataset.wgId || '')
      .filter(Boolean);

    wgDragState = {
      card,
      grid,
      startX: event.clientX,
      startY: event.clientY,
      dragging: false,
      initialOrder,
    };
    try {
      card.setPointerCapture(event.pointerId);
    } catch {
      // Безопасно игнорируем
    }
  });

  app.addEventListener('pointermove', (ev) => {
    if (wgDragState) {
      const dist = Math.hypot(ev.clientX - wgDragState.startX, ev.clientY - wgDragState.startY);
      if (!wgDragState.dragging && dist > 6) {
        wgDragState.dragging = true;
        wgDragState.card.classList.add('is-dragging');
      }
      if (wgDragState.dragging) {
        const cards = Array.from(wgDragState.grid.querySelectorAll<HTMLElement>('.tb-wg-row'));
        for (const other of cards) {
          if (other === wgDragState.card) continue;
          const r = other.getBoundingClientRect();
          if (
            ev.clientX >= r.left &&
            ev.clientX <= r.right &&
            ev.clientY >= r.top &&
            ev.clientY <= r.bottom
          ) {
            const dragIdx = cards.indexOf(wgDragState.card);
            const otherIdx = cards.indexOf(other);
            if (dragIdx < otherIdx) {
              wgDragState.grid.insertBefore(wgDragState.card, other.nextSibling);
            } else {
              wgDragState.grid.insertBefore(wgDragState.card, other);
            }
            break;
          }
        }
      }
      return;
    }

    if (activeSection !== 'appearance') return;
    const grid = app.querySelector<HTMLElement>('.st-skins-grid');
    if (!grid) return;
    const avatars = grid.querySelectorAll<HTMLElement>('.st-skin-avatar');
    avatars.forEach((av) => {
      const r = av.getBoundingClientRect();
      const dx = ev.clientX - (r.left + r.width / 2);
      const dy = ev.clientY - (r.top + r.height / 2);
      const dist = Math.hypot(dx, dy);
      if (dist > 1) {
        const mag = Math.tanh(dist / 140);
        av.style.setProperty('--gaze-x', ((dx / dist) * mag).toFixed(3));
        av.style.setProperty('--gaze-y', ((dy / dist) * mag).toFixed(3));
      }
    });
  });

  const finishSettingsWidgetDrag = (ev: PointerEvent, cancelled: boolean): void => {
    if (!wgDragState) return;
    const { card, grid, dragging, initialOrder } = wgDragState;
    wgDragState = null;
    card.classList.remove('is-dragging');
    try {
      if (card.hasPointerCapture(ev.pointerId)) {
        card.releasePointerCapture(ev.pointerId);
      }
    } catch {
      // Безопасно игнорируем
    }
    if (cancelled || !dragging) return;

    const orderedIds = Array.from(grid.querySelectorAll<HTMLElement>('.tb-wg-row'))
      .map((el) => el.dataset.wgId || '')
      .filter(Boolean);
    if (
      orderedIds.length === 0 ||
      orderedIds.join(',') === initialOrder.join(',')
    ) {
      return;
    }

    const cur: TabsConfig = {
      order: config.tabs?.order?.length ? [...config.tabs.order] : [...DEFAULT_TABS_CONFIG.order],
      hidden_tabs: [...(config.tabs?.hidden_tabs || [])],
      home_widgets: Array.isArray(config.tabs?.home_widgets)
        ? config.tabs!.home_widgets.map((w) => ({ ...w, settings: { ...(w.settings || {}) } }))
        : DEFAULT_TABS_CONFIG.home_widgets.map((w) => ({ ...w, settings: { ...(w.settings || {}) } })),
      custom_tabs: (config.tabs?.custom_tabs || []).map((ct) => ({
        ...ct,
        widgets: (ct.widgets || []).map((w) => ({ ...w, settings: { ...(w.settings || {}) } })),
      })),
    };
    const reorder = (list: TabWidgetInstance[]): TabWidgetInstance[] => {
      const map = new Map(list.map((w) => [w.id, w]));
      const next = orderedIds.map((id) => map.get(id)).filter(Boolean) as TabWidgetInstance[];
      const rest = list.filter((w) => !orderedIds.includes(w.id));
      return [...next, ...rest];
    };
    if (builderTargetTab === 'home') {
      cur.home_widgets = reorder(cur.home_widgets);
    } else {
      cur.custom_tabs = cur.custom_tabs.map((ct) =>
        ct.id === builderTargetTab ? { ...ct, widgets: reorder(ct.widgets) } : ct,
      );
    }
    void updateTabsConfig(cur).then((updated) => {
      config = updated;
      renderAll();
      showToast(tr('Порядок блоков сохранён', 'Widget order saved'));
    });
  };

  app.addEventListener('pointerup', (ev) => finishSettingsWidgetDrag(ev, false));
  app.addEventListener('pointercancel', (ev) => finishSettingsWidgetDrag(ev, true));

  window.addEventListener('unhandledrejection', (ev) => {
    console.warn('[win-island settings] unhandled rejection:', ev.reason);
    ev.preventDefault();
  });

  await listenUpdateStatus((next) => {
    updateInfo = next;
    if (activeSection === 'general') renderAll();
  });
  await listenUpdateAvailable((next) => {
    updateInfo = next;
    if (activeSection === 'general') renderAll();
  });

  renderAll();
}
