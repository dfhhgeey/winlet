import './settings.css';
import {
  hexToRgb,
  normalizePillSkin,
  normalizeSkinColor,
  parseColorInputToHex,
  PILL_SKINS,
  renderSkinAvatarSvg,
  rgbToHex,
  SKIN_COLOR_PRESETS,
} from '../core/skins';
import {
  getConfig,
  getIslandHidden,
  getShortcuts,
  listMonitors,
  listenConfigUpdated,
  listenShortcutsUpdated,
  listenVisibilityChanged,
  pickAndAddShortcut,
  recenterIsland,
  removeShortcut,
  searchWeatherCities,
  toggleIslandVisible,
  updateChatConfig,
  updateClipboardConfig,
  updateGeneralSettings,
  updatePillConfig,
  updateWeatherConfig,
} from '../core/ipc';
import type {
  AppConfig,
  AppShortcut,
  CitySearchResult,
  MonitorEntry,
  PillWidgetsConfig,
} from '../core/types';
import { icons } from '../ui/icons';

type SectionId =
  | 'general'
  | 'appearance'
  | 'pill'
  | 'weather'
  | 'apps'
  | 'clipboard'
  | 'hotkeys';

const SECTIONS: Array<{ id: SectionId; label: string; icon: string }> = [
  { id: 'general', label: 'Общие', icon: icons.settings(15) },
  { id: 'appearance', label: 'Оформление', icon: icons.sparkles(15) },
  { id: 'pill', label: 'Пилюля', icon: icons.sliders(15) },
  { id: 'weather', label: 'Погода', icon: icons.weather(15) },
  { id: 'apps', label: 'Ярлыки и Чат', icon: icons.chat(15) },
  { id: 'clipboard', label: 'Буфер обмена', icon: icons.clipboard(15) },
  { id: 'hotkeys', label: 'Хоткеи', icon: icons.terminal(15) },
];

const THEMES = [
  { id: 'obsidian', label: 'Обсидиан', preview: 'rgba(11, 12, 17, 0.98)' },
  { id: 'midnight', label: 'Полуночный', preview: 'linear-gradient(135deg, #0d1628, #101b32)' },
  { id: 'graphite', label: 'Графит', preview: 'linear-gradient(135deg, #1b1d24, #252833)' },
  { id: 'oled', label: 'OLED Чёрный', preview: '#000000' },
];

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
  let shortcuts: AppShortcut[] = await getShortcuts();
  let monitors: MonitorEntry[] = await listMonitors();
  let islandHidden = await getIslandHidden();
  let activeSection: SectionId = 'general';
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
    switch (activeSection) {
      case 'general':
        return `
          <h2 class="settings-page-title">Общие настройки</h2>
          <p class="settings-page-sub">Автозапуск, видимость острова и положение на экране.</p>

          <div class="settings-card">
            <div class="settings-card-title">Система</div>
            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">Запускать вместе с Windows</div>
                <div class="settings-row-desc">Добавляет Win Island в автозагрузку текущего пользователя (HKCU\\...\\Run).</div>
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
                <div class="settings-row-label">Видимость острова</div>
                <div class="settings-row-desc">Также можно переключать из трея или хоткеем ${escapeHtml(config.toggle_island_hotkey)}.</div>
              </div>
              <button type="button" id="btn-st-toggle-vis" class="st-btn">
                ${islandHidden ? 'Показать остров' : 'Скрыть остров'}
              </button>
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">Положение по центру экрана</div>
                <div class="settings-row-desc">Остров сам перецентрируется при смене разрешения, DPI или мониторов.</div>
              </div>
              <button type="button" id="btn-st-recenter" class="st-btn">Перецентрировать</button>
            </div>
          </div>

          <div class="settings-card">
            <div class="settings-card-title">Монитор и масштабирование DPI</div>
            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">Экран для острова</div>
                <div class="settings-row-desc">Если выбранный монитор отключить, остров автоматически вернётся на основной.</div>
              </div>
              <button type="button" id="btn-st-refresh-monitors" class="st-btn">Обновить</button>
            </div>
            <div class="st-presets" style="margin-top:0">
              <button
                type="button"
                class="st-preset-btn ${!config.preferred_monitor || config.preferred_monitor === 'primary' ? 'is-active' : ''}"
                data-st-monitor=""
              >Основной (авто)</button>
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
            <div class="settings-card-title">О конфигурации</div>
            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">Файл настроек</div>
                <div class="settings-row-desc">%APPDATA%\\win-island\\config.json — все изменения применяются мгновенно.</div>
              </div>
            </div>
          </div>
        `;

      case 'appearance':
        return `
          <h2 class="settings-page-title">Внешний вид и анимации</h2>
          <p class="settings-page-sub">Тема подложки, акцентный цвет, масштаб пилюли и отклик пружин.</p>

          <div class="settings-card">
            <div class="settings-card-title">Тема и цвет</div>
            <div class="st-themes-grid">
              ${THEMES.map(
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
                <div class="settings-row-label">Акцентный цвет</div>
                <div class="settings-row-desc">Используется для активных кнопок, индикаторов и подсветок.</div>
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
                  title="Выбрать свой цвет"
                />
              </div>
            </div>
          </div>

          <div class="settings-card">
            <div class="settings-card-title">Размеры и пружинные анимации</div>
            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">Масштаб пилюли в покое</div>
                <div class="settings-row-desc">Компактнее или крупнее (85%–115%).</div>
              </div>
              <div class="st-slider-group">
                <input type="range" id="sl-pill-scale" class="st-slider" min="85" max="115" step="5" value="${Math.round((config.pill_scale ?? 1) * 100)}" />
                <span class="st-slider-val" id="val-pill-scale">${Math.round((config.pill_scale ?? 1) * 100)}%</span>
              </div>
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">Скорость анимаций</div>
                <div class="settings-row-desc">Множитель жёсткости пружины раскрытия и схлопывания.</div>
              </div>
              <div class="st-slider-group">
                <input type="range" id="sl-anim-speed" class="st-slider" min="60" max="180" step="10" value="${Math.round(config.animation_speed * 100)}" />
                <span class="st-slider-val" id="val-anim-speed">${config.animation_speed.toFixed(1)}×</span>
              </div>
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">Задержка раскрытия</div>
                <div class="settings-row-desc">Пауза при наведении курсора, чтобы остров не мигал случайно.</div>
              </div>
              <div class="st-slider-group">
                <input type="range" id="sl-expand-delay" class="st-slider" min="40" max="400" step="20" value="${config.expand_delay_ms}" />
                <span class="st-slider-val" id="val-expand-delay">${config.expand_delay_ms} мс</span>
              </div>
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">Задержка схлопывания</div>
                <div class="settings-row-desc">Сколько держать панель открытой после ухода курсора.</div>
              </div>
              <div class="st-slider-group">
                <input type="range" id="sl-collapse-delay" class="st-slider" min="150" max="1000" step="50" value="${config.collapse_delay_ms}" />
                <span class="st-slider-val" id="val-collapse-delay">${config.collapse_delay_ms} мс</span>
              </div>
            </div>
          </div>

          <div class="settings-card">
            <div class="settings-card-title">Жилец пилюли (сменный скин-персонаж)</div>
            <div class="st-skins-grid">
              ${PILL_SKINS.map((sk) => {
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
                PILL_SKINS.find((s) => s.id === normalizePillSkin(config.pill_skin))?.accent ||
                '#fbbf24';
              const displayHex = curHex || fallbackAccent;
              const rgb = hexToRgb(displayHex) || { r: 251, g: 191, b: 36 };
              const rgbCode = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
              return `
                <div class="st-skin-color-box">
                  <div class="settings-row">
                    <div class="settings-row-info">
                      <div class="settings-row-label">Цвет жильца</div>
                      <div class="settings-row-desc">${curHex ? `Задан вручную: ${rgbCode} (${curHex.toUpperCase()})` : 'Авто — родная палитра персонажа и реакция на настроение.'}</div>
                    </div>
                    <div class="st-swatches">
                      <button
                        type="button"
                        id="btn-st-skin-color-auto"
                        class="st-preset-btn ${!curHex ? 'is-active' : ''}"
                      >Авто</button>
                      ${SKIN_COLOR_PRESETS.map(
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
                        title="Выбрать произвольный цвет"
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
                      placeholder="rgb(255, 140, 60) или 255, 140, 60"
                      autocomplete="off"
                    />
                    <button type="button" id="btn-st-skin-rgb-apply" class="st-btn is-primary">Применить</button>
                  </div>
                </div>
              `;
            })()}
          </div>

          <div class="settings-card">
            <div class="settings-card-title">Живые эффекты и сезонный режим</div>
            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">Пульсация края в такт музыке</div>
                <div class="settings-row-desc">Контур острова светится и упруго пульсирует под реальный бит воспроизведения (0% CPU на паузе).</div>
              </div>
              <button
                type="button"
                id="btn-st-music-pulse"
                class="st-switch ${config.music_pulse ? 'is-on' : ''}"
              ></button>
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">Сезонный режим (снег и гирлянда)</div>
                <div class="settings-row-desc">Тёплая гирлянда вдоль верхней кромки и мягкий снегопад внутри острова.</div>
              </div>
              <div class="st-presets" style="margin-top:0">
                ${[
                  { id: 'auto', label: 'Авто (зимой)' },
                  { id: 'winter', label: 'Зима всегда' },
                  { id: 'off', label: 'Выкл' },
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

      case 'pill': {
        const items: Array<{
          key: keyof Omit<PillWidgetsConfig, 'metrics_interval_ms'>;
          label: string;
          desc: string;
        }> = [
          { key: 'show_battery', label: 'Батарея ноутбука', desc: 'На стационарном ПК скрывается автоматически.' },
          { key: 'show_bluetooth', label: 'Заряд Bluetooth-устройств', desc: 'Показывает подключённые наушники и аксессуары с зарядом.' },
          { key: 'show_cpu', label: 'Загрузка CPU', desc: 'Текущая нагрузка процессора в процентах.' },
          { key: 'show_ram', label: 'Использование RAM', desc: 'Доля занятой оперативной памяти.' },
          { key: 'show_network', label: 'Скорость сети', desc: 'Компактный индикатор входящей/исходящей скорости.' },
          { key: 'show_privacy', label: 'Микрофон и камера заняты', desc: 'Оранжевая и зелёная точки при активном микрофоне или веб-камере.' },
          { key: 'show_keyboard', label: 'Раскладка и Caps Lock', desc: 'Текущий язык ввода (RU/EN) и подсветка активного CAPS.' },
          { key: 'show_downloads', label: 'Прогресс загрузок', desc: 'Активные загрузки браузеров (.crdownload/.part) и Steam.' },
          { key: 'show_win_notifications', label: 'Уведомления Windows', desc: 'Показ новых системных уведомлений в острове и счётчик непрочитанных.' },
          { key: 'show_copied_badge', label: 'Индикатор «Скопировано»', desc: 'Короткая зелёная отметка в пилюле при копировании в буфер.' },
          { key: 'show_apps_status', label: 'Статус Steam и OBS', desc: 'Запущенная игра в Steam и статус записи/эфира OBS Studio.' },
          { key: 'show_pill_lyrics', label: 'Текст песни в пилюле', desc: 'Показывает текущую строку синхронизированного текста (LRCLIB) прямо в свёрнутой пилюле.' },
        ];
        return `
          <h2 class="settings-page-title">Что показывать в пилюле</h2>
          <p class="settings-page-sub">Выключенные метрики не опрашиваются и не расходуют CPU.</p>

          <div class="settings-card">
            <div class="settings-card-title">Виджеты состояния Idle</div>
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

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">Интервал обновления метрик</div>
                <div class="settings-row-desc">Частота обновления CPU/RAM/сети (по умолчанию 1.5 сек).</div>
              </div>
              <div class="st-slider-group">
                <input type="range" id="sl-metrics-interval" class="st-slider" min="1000" max="5000" step="250" value="${config.pill.metrics_interval_ms}" />
                <span class="st-slider-val" id="val-metrics-interval">${(config.pill.metrics_interval_ms / 1000).toFixed(2)} с</span>
              </div>
            </div>
          </div>
        `;
      }

      case 'weather':
        return `
          <h2 class="settings-page-title">Погода (Open-Meteo)</h2>
          <p class="settings-page-sub">Автоматическое определение города по IP или ручной выбор без API-ключей.</p>

          <div class="settings-card">
            <div class="settings-card-title">Местоположение</div>
            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">Определять город автоматически по IP</div>
                <div class="settings-row-desc">Текущий выбор: ${config.weather.auto_location ? 'Авто по IP' : escapeHtml(config.weather.manual_city || 'Не задан')}</div>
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
                placeholder="Найти город (например, Москва, Санкт-Петербург, London)…"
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
                <div class="settings-row-label">Период обновления кэша</div>
                <div class="settings-row-desc">Как часто запрашивать свежий прогноз у Open-Meteo.</div>
              </div>
              <div class="st-slider-group">
                <input type="range" id="sl-weather-interval" class="st-slider" min="10" max="60" step="5" value="${config.weather.refresh_interval_min}" />
                <span class="st-slider-val" id="val-weather-interval">${config.weather.refresh_interval_min} мин</span>
              </div>
            </div>
          </div>
        `;

      case 'apps':
        return `
          <h2 class="settings-page-title">Ярлыки и провайдеры чата</h2>
          <p class="settings-page-sub">Быстрые приложения на «Главной» и веб-сервисы ИИ во вкладке «Чат».</p>

          <div class="settings-card">
            <div class="settings-row">
              <div class="settings-card-title">Ярлыки приложений (${shortcuts.length})</div>
              <button type="button" id="btn-st-add-shortcut" class="st-btn is-primary">
                ${icons.plus(13)}
                <span>Добавить .exe / .lnk</span>
              </button>
            </div>
            <div class="st-list">
              ${
                shortcuts.length === 0
                  ? '<div class="settings-row-desc">Пока нет ярлыков. Добавьте через кнопку выше или перетащите файл на остров.</div>'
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
              <div class="settings-card-title">Провайдеры вкладки «Чат» (${config.chat.providers.length})</div>
              <button type="button" id="btn-st-reset-chat" class="st-btn">Сбросить по умолчанию</button>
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
                        title="Удалить провайдера"
                      >
                        ${icons.trash(13)}
                      </button>
                    </div>
                  `,
                )
                .join('')}
            </div>

            <div class="st-inline-form">
              <input type="text" id="input-st-chat-name" class="st-input" placeholder="Название (например, Claude)" />
              <input type="text" id="input-st-chat-url" class="st-input" placeholder="https://claude.ai/" />
              <button type="button" id="btn-st-add-chat" class="st-btn is-primary">
                ${icons.plus(13)}
                <span>Добавить</span>
              </button>
            </div>
          </div>
        `;

      case 'clipboard':
        return `
          <h2 class="settings-page-title">Буфер обмена</h2>
          <p class="settings-page-sub">Лимит локальной истории, уведомления и фильтр менеджеров паролей.</p>

          <div class="settings-card">
            <div class="settings-card-title">Хранение и уведомления</div>
            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">Лимит записей в истории</div>
                <div class="settings-row-desc">Старые незакреплённые записи автоматически удаляются.</div>
              </div>
              <div class="st-slider-group">
                <input type="range" id="sl-clip-limit" class="st-slider" min="20" max="500" step="10" value="${config.clipboard.max_items}" />
                <span class="st-slider-val" id="val-clip-limit">${config.clipboard.max_items}</span>
              </div>
            </div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">Уведомление «Скопировано: …» в пилюле</div>
                <div class="settings-row-desc">Показывать короткий тост при копировании нового фрагмента.</div>
              </div>
              <button
                type="button"
                id="btn-st-clip-notif"
                class="st-switch ${config.clipboard.show_copy_notification ? 'is-on' : ''}"
              ></button>
            </div>
          </div>

          <div class="settings-card">
            <div class="settings-card-title">Исключённые процессы (не записывать пароли)</div>
            <div class="st-tags">
              ${config.clipboard.excluded_processes
                .map(
                  (proc) => `
                    <span class="st-tag">
                      <span>${escapeHtml(proc)}</span>
                      <button type="button" data-st-del-proc="${escapeHtml(proc)}" title="Удалить">${icons.close(11)}</button>
                    </span>
                  `,
                )
                .join('')}
            </div>

            <div class="st-inline-form">
              <input type="text" id="input-st-proc" class="st-input" placeholder="Имя процесса, например KeePassXC.exe" />
              <button type="button" id="btn-st-add-proc" class="st-btn is-primary">Добавить</button>
            </div>
          </div>
        `;

      case 'hotkeys':
        return `
          <h2 class="settings-page-title">Глобальные горячие клавиши</h2>
          <p class="settings-page-sub">Работают поверх любых приложений. Кликни в поле и нажми нужное сочетание.</p>

          <div class="settings-card">
            <div class="settings-card-title">Управление островом и захватом</div>

            <div class="settings-row">
              <div class="settings-row-info">
                <div class="settings-row-label">Командная строка</div>
                <div class="settings-row-desc">Поиск программ/файлов, калькулятор, валюты, таймеры и яркость.</div>
              </div>
              <input
                type="text"
                id="input-st-hk-command"
                class="st-input st-hotkey-input"
                value="${escapeHtml(config.command_hotkey)}"
                readonly
                title="Нажмите и введите комбинацию клавиш"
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
                <div class="settings-row-label">Показать / скрыть остров</div>
                <div class="settings-row-desc">Быстро прячет остров с экрана или возвращает его обратно.</div>
              </div>
              <input
                type="text"
                id="input-st-hk-toggle"
                class="st-input st-hotkey-input"
                value="${escapeHtml(config.toggle_island_hotkey)}"
                readonly
                title="Нажмите и введите комбинацию клавиш"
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
                <div class="settings-row-label">Скриншот области</div>
                <div class="settings-row-desc">Запускает оверлей выделения области с редактором разметки.</div>
              </div>
              <input
                type="text"
                id="input-st-hk-region"
                class="st-input st-hotkey-input"
                value="${escapeHtml(config.screenshot.region_hotkey)}"
                readonly
                title="Нажмите и введите комбинацию клавиш"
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
                <div class="settings-row-label">Исправить раскладку (RU↔EN)</div>
                <div class="settings-row-desc">Переводит выделенный текст или последнее набранное слово в любом окне («ghbdtn» → «привет»).</div>
              </div>
              <input
                type="text"
                id="input-st-hk-layout"
                class="st-input st-hotkey-input"
                value="${escapeHtml(config.layout_fix_hotkey || 'Ctrl+Shift+L')}"
                readonly
                title="Нажмите и введите комбинацию клавиш"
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
                <div class="settings-row-label">Голос в текст (диктовка)</div>
                <div class="settings-row-desc">Запускает голосовой ввод Windows (RU/EN) прямо в текущее активное поле ввода.</div>
              </div>
              <input
                type="text"
                id="input-st-hk-voice"
                class="st-input st-hotkey-input"
                value="${escapeHtml(config.voice_hotkey || 'Ctrl+Shift+M')}"
                readonly
                title="Нажмите и введите комбинацию клавиш"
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

  const renderAll = (preserveCityFocus = false): void => {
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
              <div class="settings-brand-sub">Настройки</div>
            </div>
          </div>

          <nav class="settings-nav">
            ${SECTIONS.map(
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

          <div id="settings-toast" class="settings-toast">Сохранено</div>
        </aside>

        <main class="settings-main" id="settings-main">
          ${renderSection()}
        </main>
      </div>
    `;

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
      renderAll();
      return;
    }

    if (target.closest('#btn-st-autostart')) {
      void updateGeneralSettings({ autostart: !config.autostart })
        .then((updated) => {
          config = updated;
          renderAll();
          showToast(updated.autostart ? 'Автозапуск включён' : 'Автозапуск отключён');
        })
        .catch((err) => showToast(String(err), true));
      return;
    }

    if (target.closest('#btn-st-toggle-vis')) {
      void toggleIslandVisible().then((hidden) => {
        islandHidden = hidden;
        renderAll();
        showToast(hidden ? 'Остров скрыт' : 'Остров показан');
      });
      return;
    }

    if (target.closest('#btn-st-recenter')) {
      void recenterIsland()
        .then(() => showToast('Остров выровнен по центру'))
        .catch((err) => showToast(String(err), true));
      return;
    }

    if (target.closest('#btn-st-refresh-monitors')) {
      void listMonitors().then((list) => {
        monitors = list;
        renderAll();
        showToast(`Найдено мониторов: ${list.length}`);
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
          showToast(nextMon ? 'Монитор острова обновлён' : 'Выбран основной монитор');
        })
        .catch((err) => showToast(String(err), true));
      return;
    }

    const themeBtn = target.closest<HTMLButtonElement>('[data-st-theme]');
    if (themeBtn && themeBtn.dataset.stTheme) {
      void updateGeneralSettings({ theme: themeBtn.dataset.stTheme }).then((updated) => {
        config = updated;
        renderAll();
        showToast('Тема обновлена');
      });
      return;
    }

    const accentBtn = target.closest<HTMLButtonElement>('[data-st-accent]');
    if (accentBtn && accentBtn.dataset.stAccent) {
      void updateGeneralSettings({ accent_color: accentBtn.dataset.stAccent }).then((updated) => {
        config = updated;
        applyAccent();
        renderAll();
        showToast('Акцентный цвет обновлён');
      });
      return;
    }

    if (target.closest('#btn-st-music-pulse')) {
      void updateGeneralSettings({ music_pulse: !config.music_pulse }).then((updated) => {
        config = updated;
        renderAll();
        showToast(updated.music_pulse ? 'Пульсация в такт музыке включена' : 'Пульсация отключена');
      });
      return;
    }

    const seasonalBtn = target.closest<HTMLButtonElement>('[data-st-seasonal]');
    if (seasonalBtn && seasonalBtn.dataset.stSeasonal) {
      void updateGeneralSettings({ seasonal_mode: seasonalBtn.dataset.stSeasonal }).then((updated) => {
        config = updated;
        renderAll();
        showToast('Сезонный режим обновлён');
      });
      return;
    }

    const skinBtn = target.closest<HTMLButtonElement>('[data-st-skin]');
    if (skinBtn && skinBtn.dataset.stSkin) {
      void updateGeneralSettings({ pill_skin: skinBtn.dataset.stSkin }).then((updated) => {
        config = updated;
        renderAll();
        const found = PILL_SKINS.find((s) => s.id === updated.pill_skin);
        showToast(`Жилец пилюли: ${found?.name ?? updated.pill_skin}`);
      });
      return;
    }

    if (target.closest('#btn-st-skin-color-auto')) {
      void updateGeneralSettings({ pill_skin_color: '' }).then((updated) => {
        config = updated;
        renderAll();
        showToast('Цвет жильца: Авто');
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
        showToast(rgb ? `Цвет жильца: rgb(${rgb.r}, ${rgb.g}, ${rgb.b})` : 'Цвет жильца обновлён');
      });
      return;
    }

    if (target.closest('#btn-st-skin-rgb-apply')) {
      const codeInput = document.getElementById('input-st-skin-rgb') as HTMLInputElement | null;
      const parsed = parseColorInputToHex(codeInput?.value || '');
      if (!parsed) {
        showToast('Введите RGB в формате 255, 140, 60 или rgb(255, 140, 60)', true);
        return;
      }
      void updateGeneralSettings({ pill_skin_color: parsed }).then((updated) => {
        config = updated;
        renderAll();
        const rgb = hexToRgb(parsed);
        showToast(rgb ? `Цвет жильца: rgb(${rgb.r}, ${rgb.g}, ${rgb.b})` : 'Цвет жильца обновлён');
      });
      return;
    }

    const pillBtn = target.closest<HTMLButtonElement>('[data-st-pill]');
    if (pillBtn && pillBtn.dataset.stPill) {
      const key = pillBtn.dataset.stPill as keyof Omit<PillWidgetsConfig, 'metrics_interval_ms'>;
      const nextPill = { ...config.pill, [key]: !config.pill[key] };
      void updatePillConfig(nextPill).then((updated) => {
        config = updated;
        renderAll();
        showToast('Пилюля обновлена');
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
        showToast('Настройки погоды сохранены');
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
          showToast(`Город: ${city.name}`);
        });
      }
      return;
    }

    if (target.closest('#btn-st-add-shortcut')) {
      void pickAndAddShortcut().then(async (added) => {
        if (added) {
          shortcuts = await getShortcuts();
          renderAll();
          showToast(`Добавлен ярлык: ${added.name}`);
        }
      });
      return;
    }

    const delScBtn = target.closest<HTMLButtonElement>('[data-st-del-shortcut]');
    if (delScBtn && delScBtn.dataset.stDelShortcut) {
      void removeShortcut(delScBtn.dataset.stDelShortcut).then((updated) => {
        shortcuts = updated;
        renderAll();
        showToast('Ярлык удалён');
      });
      return;
    }

    if (target.closest('#btn-st-add-chat')) {
      const nameInput = document.getElementById('input-st-chat-name') as HTMLInputElement | null;
      const urlInput = document.getElementById('input-st-chat-url') as HTMLInputElement | null;
      const name = nameInput?.value.trim() ?? '';
      let url = urlInput?.value.trim() ?? '';
      if (!name || !url) {
        showToast('Укажите название и URL провайдера', true);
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
        showToast(`Провайдер «${name}» добавлен`);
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
      void updateChatConfig({ providers: remaining, active_provider_id: nextActive }).then(
        (updated) => {
          config = updated;
          renderAll();
          showToast('Провайдер удалён');
        },
      );
      return;
    }

    if (target.closest('#btn-st-reset-chat')) {
      void updateChatConfig({
        providers: DEFAULT_CHAT_PROVIDERS,
        active_provider_id: 'chatgpt',
      }).then((updated) => {
        config = updated;
        renderAll();
        showToast('Провайдеры чата сброшены');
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
        showToast('Настройки буфера сохранены');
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
        showToast('Процесс уже в списке', true);
        return;
      }
      void updateClipboardConfig({
        ...config.clipboard,
        excluded_processes: [...config.clipboard.excluded_processes, proc],
      }).then((updated) => {
        config = updated;
        renderAll();
        showToast(`Исключён: ${proc}`);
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
        showToast(`Удалён из исключений: ${proc}`);
      });
      return;
    }

    const hkCommandBtn = target.closest<HTMLButtonElement>('[data-st-hk-command]');
    if (hkCommandBtn && hkCommandBtn.dataset.stHkCommand) {
      void updateGeneralSettings({ command_hotkey: hkCommandBtn.dataset.stHkCommand })
        .then((updated) => {
          config = updated;
          renderAll();
          showToast(`Хоткей командной строки: ${updated.command_hotkey}`);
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
          showToast(`Хоткей острова: ${updated.toggle_island_hotkey}`);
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
          showToast(`Хоткей области: ${updated.screenshot.region_hotkey}`);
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
          showToast(`Хоткей раскладки: ${updated.layout_fix_hotkey}`);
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
          showToast(`Хоткей диктовки: ${updated.voice_hotkey}`);
        })
        .catch((err) => showToast(String(err), true));
    }
  });

  app.addEventListener('input', (event) => {
    const el = event.target as HTMLInputElement;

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
      if (v) v.textContent = `${el.value} мс`;
      return;
    }
    if (el.id === 'sl-collapse-delay') {
      const v = document.getElementById('val-collapse-delay');
      if (v) v.textContent = `${el.value} мс`;
      return;
    }
    if (el.id === 'sl-metrics-interval') {
      const v = document.getElementById('val-metrics-interval');
      if (v) v.textContent = `${(Number(el.value) / 1000).toFixed(2)} с`;
      return;
    }
    if (el.id === 'sl-weather-interval') {
      const v = document.getElementById('val-weather-interval');
      if (v) v.textContent = `${el.value} мин`;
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

    if (el.id === 'input-st-accent-color') {
      void updateGeneralSettings({ accent_color: el.value }).then((updated) => {
        config = updated;
        applyAccent();
        showToast('Акцентный цвет обновлён');
      });
      return;
    }
    if (el.id === 'input-st-skin-color-picker') {
      const hex = el.value.toLowerCase();
      void updateGeneralSettings({ pill_skin_color: hex }).then((updated) => {
        config = updated;
        renderAll();
        const rgb = hexToRgb(hex);
        showToast(rgb ? `Цвет жильца: rgb(${rgb.r}, ${rgb.g}, ${rgb.b})` : 'Цвет жильца обновлён');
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
        showToast(`Цвет жильца: rgb(${r}, ${g}, ${b})`);
      });
      return;
    }
    if (el.id === 'sl-pill-scale') {
      void updateGeneralSettings({ pill_scale: Number(el.value) / 100 }).then((updated) => {
        config = updated;
        showToast('Масштаб пилюли обновлён');
      });
      return;
    }
    if (el.id === 'sl-anim-speed') {
      void updateGeneralSettings({ animation_speed: Number(el.value) / 100 }).then((updated) => {
        config = updated;
        showToast('Скорость анимаций обновлена');
      });
      return;
    }
    if (el.id === 'sl-expand-delay') {
      void updateGeneralSettings({ expand_delay_ms: Number(el.value) }).then((updated) => {
        config = updated;
        showToast('Задержка раскрытия сохранена');
      });
      return;
    }
    if (el.id === 'sl-collapse-delay') {
      void updateGeneralSettings({ collapse_delay_ms: Number(el.value) }).then((updated) => {
        config = updated;
        showToast('Задержка схлопывания сохранена');
      });
      return;
    }
    if (el.id === 'sl-metrics-interval') {
      void updatePillConfig({
        ...config.pill,
        metrics_interval_ms: Number(el.value),
      }).then((updated) => {
        config = updated;
        showToast('Интервал метрик обновлён');
      });
      return;
    }
    if (el.id === 'sl-weather-interval') {
      void updateWeatherConfig({
        ...config.weather,
        refresh_interval_min: Number(el.value),
      }).then((updated) => {
        config = updated;
        showToast('Период погоды обновлён');
      });
      return;
    }
    if (el.id === 'sl-clip-limit') {
      void updateClipboardConfig({
        ...config.clipboard,
        max_items: Number(el.value),
      }).then((updated) => {
        config = updated;
        showToast(`Лимит буфера: ${updated.clipboard.max_items}`);
      });
    }
  });

  app.addEventListener('keydown', (event) => {
    const el = event.target as HTMLInputElement;
    if (el.id === 'input-st-skin-rgb' && event.key === 'Enter') {
      event.preventDefault();
      const parsed = parseColorInputToHex(el.value || '');
      if (!parsed) {
        showToast('Введите RGB в формате 255, 140, 60 или rgb(255, 140, 60)', true);
        return;
      }
      void updateGeneralSettings({ pill_skin_color: parsed }).then((updated) => {
        config = updated;
        renderAll();
        const rgb = hexToRgb(parsed);
        showToast(rgb ? `Цвет жильца: rgb(${rgb.r}, ${rgb.g}, ${rgb.b})` : 'Цвет жильца обновлён');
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
        showToast(`Хоткей задан: ${combo}`);
      })
      .catch((err) => showToast(String(err), true));
  });

  await listenConfigUpdated((updated) => {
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

  // Живое слежение глаз жильцов на карточках превью в разделе «Оформление»
  app.addEventListener('pointermove', (ev) => {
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

  window.addEventListener('unhandledrejection', (ev) => {
    console.warn('[win-island settings] unhandled rejection:', ev.reason);
    ev.preventDefault();
  });

  renderAll();
}
