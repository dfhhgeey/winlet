import './command.css';
import { getLang, setLang, tr } from '../../core/i18n';
import {
  addTimer,
  cancelTimer,
  copyTextToClipboard,
  getActiveTimers,
  getBrightness,
  getConfig,
  getCurrencyRates,
  hideCommandPalette,
  launchCommandPath,
  listenCommandOpened,
  listenConfigUpdated,
  listenTimersUpdated,
  runCommandIslandAction,
  searchCommandItems,
  setBrightness,
} from '../../core/ipc';
import type {
  CommandSearchItem,
  CurrencyRatesPayload,
  TimerEntry,
} from '../../core/types';
import { icons } from '../../ui/icons';
import {
  formatSmartNumber,
  formatTimerHuman,
  parseBrightnessQuery,
  parseCurrencyQuery,
  parseTimerQuery,
  tryConvertUnit,
  tryEvaluateMath,
} from './parsers';

interface PaletteActionItem {
  id: string;
  kind: 'answer' | 'timer_create' | 'timer_active' | 'brightness' | 'action' | 'app' | 'file';
  title: string;
  subtitle: string;
  badge?: string;
  icon: string;
  iconClass?: string;
  hint: string;
  filePath?: string;
  run: (ctrlKey?: boolean) => Promise<void>;
}

function getIslandQuickActions(): Array<{
  id: string;
  title: string;
  subtitle: string;
  keywords: string;
  icon: string;
}> {
  return [
    { id: 'region', title: tr('Скриншот области', 'Region screenshot'), subtitle: tr('Выделить область и открыть редактор', 'Select a region and open editor'), keywords: 'скриншот область screenshot region', icon: icons.crop(15) },
    { id: 'record', title: tr('Запись экрана', 'Screen recording'), subtitle: tr('Записать область или весь экран в MP4', 'Record region or full screen to MP4'), keywords: 'запись экрана видео record video', icon: icons.video(15) },
    { id: 'ocr', title: tr('Текст с экрана (OCR)', 'Text from screen (OCR)'), subtitle: tr('Распознать текст через Windows OCR', 'Recognize text via Windows OCR'), keywords: 'текст с экрана ocr распознать text', icon: icons.scanText(15) },
    { id: 'qr', title: tr('Сканировать QR-код', 'Scan QR code'), subtitle: tr('Распознать QR с экрана', 'Read QR code from screen'), keywords: 'qr код сканер scan', icon: icons.qr(15) },
    { id: 'picker', title: tr('Пипетка (цвет с экрана)', 'Color picker (eyedropper)'), subtitle: tr('Скопировать HEX и RGB пикселя', 'Copy HEX and RGB color of a pixel'), keywords: 'пипетка цвет color hex picker eyedropper', icon: icons.pipette(15) },
    { id: 'settings', title: tr('Настройки Win Island', 'Win Island Settings'), subtitle: tr('Открыть окно настроек', 'Open settings window'), keywords: 'настройки settings config preferences', icon: icons.settings(15) },
    { id: 'toggle_island', title: tr('Скрыть / показать остров', 'Hide / show island'), subtitle: tr('Переключить видимость острова', 'Toggle island visibility'), keywords: 'скрыть показать остров hide show island toggle', icon: icons.sparkles(15) },
  ];
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Запускает всплывающее окно командной строки (Alt+Space)
export async function bootstrapCommandPalette(): Promise<void> {
  document.documentElement.classList.add('is-command-window');
  const app = document.getElementById('app');
  if (!app) return;

  const cfg = await getConfig().catch(() => null);
  if (cfg?.language) {
    setLang(cfg.language);
  }
  if (cfg?.accent_color) {
    document.documentElement.style.setProperty('--cmd-accent', cfg.accent_color);
  }

  const getInputPlaceholder = (): string =>
    tr(
      'Программы, файлы, 2+2*5, 100$ в руб, таймер 5 мин, яркость 70…',
      'Apps, files, 2+2*5, 100 usd to eur, timer 5m, brightness 70…',
    );
  const getFooterHint = (): string =>
    tr(
      '↵ выполнить · ↑↓ выбор · Ctrl+↵ показать в папке',
      '↵ run · ↑↓ select · Ctrl+↵ show in folder',
    );

  let query = '';
  let selectedIdx = 0;
  let searchResults: CommandSearchItem[] = [];
  let activeTimers: TimerEntry[] = await getActiveTimers().catch(() => []);
  let fxRates: CurrencyRatesPayload | null = null;
  let fxLoading = false;
  let fxError: string | null = null;
  let currentBrightness: number | null = null;
  let brightnessFetched = false;
  let searchTimer: number | null = null;
  let openedAt = performance.now();
  let statusMsg: { text: string; isError?: boolean } | null = null;

  app.innerHTML = `
    <div class="cmd-shell" id="cmd-shell">
      <div class="cmd-input-row">
        <span class="cmd-search-icon">${icons.search(17)}</span>
        <input
          type="text"
          id="cmd-input"
          class="cmd-input"
          placeholder="${getInputPlaceholder()}"
          autocomplete="off"
          spellcheck="false"
        />
        <span class="cmd-kbd">Esc</span>
      </div>
      <div class="cmd-body" id="cmd-body"></div>
      <div class="cmd-footer">
        <span id="cmd-footer-left">${getFooterHint()}</span>
        <span id="cmd-footer-right">Alt+Space</span>
      </div>
    </div>
  `;

  const input = document.getElementById('cmd-input') as HTMLInputElement;
  const bodyEl = document.getElementById('cmd-body') as HTMLElement;
  const footerLeft = document.getElementById('cmd-footer-left') as HTMLElement;

  let currentItems: PaletteActionItem[] = [];

  const setStatus = (text: string, isError = false): void => {
    statusMsg = { text, isError };
    footerLeft.innerHTML = `<span class="cmd-status-msg ${isError ? 'is-error' : ''}">${escapeHtml(text)}</span>`;
  };

  const resetFooter = (): void => {
    statusMsg = null;
    footerLeft.textContent = getFooterHint();
  };

  const ensureCurrencyRates = (): void => {
    if (fxRates || fxLoading) return;
    fxLoading = true;
    fxError = null;
    void getCurrencyRates()
      .then((res) => {
        fxRates = res;
        fxError = null;
      })
      .catch((err) => {
        fxError = String(err);
      })
      .finally(() => {
        fxLoading = false;
        rebuildAndRender();
      });
  };

  const ensureBrightnessLoaded = (): void => {
    if (brightnessFetched) return;
    brightnessFetched = true;
    void getBrightness()
      .then((val) => {
        currentBrightness = val;
        rebuildAndRender();
      })
      .catch(() => {});
  };

  const applyBrightnessValue = async (targetPct: number, closeAfter = false): Promise<void> => {
    const clamped = Math.max(0, Math.min(100, Math.round(targetPct)));
    try {
      const actual = await setBrightness(clamped);
      currentBrightness = actual;
      setStatus(tr(`Яркость установлена: ${actual}%`, `Brightness set to ${actual}%`));
      if (closeAfter) {
        window.setTimeout(() => void hideCommandPalette(), 260);
      } else {
        rebuildAndRender();
      }
    } catch (err) {
      setStatus(String(err), true);
    }
  };

  const buildItems = (): { items: PaletteActionItem[]; showBrightnessCard: boolean } => {
    const items: PaletteActionItem[] = [];
    const q = query.trim();
    let showBrightnessCard = false;

    if (!q) {
      // Если есть активные таймеры — показываем их сразу на пустом запросе
      for (const t of activeTimers) {
        const leftStr = formatTimerHuman(t.remaining_sec);
        items.push({
          id: `tmr-${t.id}`,
          kind: 'timer_active',
          title: tr(`${t.label} — осталось ${leftStr}`, `${t.label} — ${leftStr} left`),
          subtitle: t.is_reminder
            ? tr('Активное напоминание · Enter — отменить', 'Active reminder · Enter to cancel')
            : tr('Активный таймер · Enter — отменить', 'Active timer · Enter to cancel'),
          icon: icons.clock(15),
          iconClass: 'is-timer',
          hint: tr('Отменить', 'Cancel'),
          run: async () => {
            activeTimers = await cancelTimer(t.id);
            setStatus(tr(`Отменено: ${t.label}`, `Cancelled: ${t.label}`));
            rebuildAndRender();
          },
        });
      }
      return { items, showBrightnessCard };
    }

    // 1. Калькулятор
    const mathRes = tryEvaluateMath(q);
    if (mathRes) {
      items.push({
        id: 'calc',
        kind: 'answer',
        title: mathRes.formatted,
        subtitle: `${mathRes.expression} = ${mathRes.formatted}`,
        badge: tr('Калькулятор', 'Calculator'),
        icon: icons.sparkles(15),
        hint: tr('↵ копировать', '↵ copy'),
        run: async () => {
          await copyTextToClipboard(mathRes.formatted);
          await hideCommandPalette();
        },
      });
    }

    // 2. Конвертер единиц
    const unitRes = tryConvertUnit(q);
    if (unitRes) {
      items.push({
        id: 'unit',
        kind: 'answer',
        title: unitRes.formatted,
        subtitle: `${unitRes.fromLabel} = ${unitRes.formatted}`,
        badge: tr('Конвертер единиц', 'Unit converter'),
        icon: icons.arrowLeftRight(15),
        hint: tr('↵ копировать', '↵ copy'),
        run: async () => {
          await copyTextToClipboard(unitRes.formatted);
          await hideCommandPalette();
        },
      });
    }

    // 3. Конвертер валют
    const fxQuery = parseCurrencyQuery(q);
    if (fxQuery) {
      ensureCurrencyRates();
      if (fxRates) {
        const rateFrom = fxRates.rates[fxQuery.from];
        const rateTo = fxRates.rates[fxQuery.to];
        if (rateFrom && rateTo) {
          const converted = (fxQuery.amount / rateFrom) * rateTo;
          const formattedNum = converted.toLocaleString(getLang() === 'en' ? 'en-US' : 'ru-RU', {
            maximumFractionDigits: 2,
          });
          const copyVal = formatSmartNumber(Number(converted.toFixed(2)));
          items.push({
            id: 'fx',
            kind: 'answer',
            title: `${formattedNum} ${fxQuery.to}`,
            subtitle: `${formatSmartNumber(fxQuery.amount)} ${fxQuery.from} → ${fxQuery.to}${fxRates.stale ? tr(' (кэш)', ' (cached)') : ''}`,
            badge: tr('Курс валют', 'Currency rates'),
            icon: icons.arrowLeftRight(15),
            hint: tr('↵ копировать', '↵ copy'),
            run: async () => {
              await copyTextToClipboard(`${copyVal} ${fxQuery.to}`);
              await hideCommandPalette();
            },
          });
        }
      } else {
        items.push({
          id: 'fx-loading',
          kind: 'answer',
          title: fxError ? tr('Нет данных о курсах', 'No exchange rate data') : tr('Загрузка курсов валют…', 'Loading exchange rates…'),
          subtitle: fxError ?? `${fxQuery.amount} ${fxQuery.from} → ${fxQuery.to}`,
          badge: tr('Курс валют', 'Currency rates'),
          icon: icons.loader(15),
          hint: fxError ? tr('Ошибка сети', 'Network error') : '…',
          run: async () => {},
        });
      }
    }

    // 4. Таймер / напоминание фразой
    const timerQ = parseTimerQuery(q);
    if (timerQ) {
      items.push({
        id: 'timer-new',
        kind: 'timer_create',
        title: timerQ.isReminder
          ? tr(`Напомнить: «${timerQ.label}»`, `Remind: "${timerQ.label}"`)
          : tr(`Запустить таймер: ${timerQ.label}`, `Start timer: ${timerQ.label}`),
        subtitle: timerQ.summary,
        icon: icons.clock(15),
        iconClass: 'is-timer',
        hint: tr('↵ запустить', '↵ start'),
        run: async () => {
          await addTimer(timerQ.label, timerQ.durationSec, timerQ.isReminder);
          await hideCommandPalette();
        },
      });
    }

    // Список активных таймеров по запросу «таймеры»
    if (/^(?:таймер|timer|напомин|remind)/i.test(q) && activeTimers.length > 0) {
      for (const t of activeTimers) {
        items.push({
          id: `tmr-${t.id}`,
          kind: 'timer_active',
          title: `${t.label} — ${formatTimerHuman(t.remaining_sec)}`,
          subtitle: tr('Нажмите Enter, чтобы отменить', 'Press Enter to cancel'),
          icon: icons.clock(15),
          iconClass: 'is-timer',
          hint: tr('Отменить', 'Cancel'),
          run: async () => {
            activeTimers = await cancelTimer(t.id);
            rebuildAndRender();
          },
        });
      }
    }

    // 5. Яркость экрана
    const brightQ = parseBrightnessQuery(q);
    if (brightQ) {
      ensureBrightnessLoaded();
      showBrightnessCard = true;
      const baseCur = currentBrightness ?? 50;
      const targetVal =
        brightQ.mode === 'set'
          ? (brightQ.value ?? 50)
          : brightQ.mode === 'delta'
            ? Math.max(0, Math.min(100, baseCur + (brightQ.value ?? 0)))
            : baseCur;

      if (brightQ.mode !== 'show') {
        items.push({
          id: 'bright-apply',
          kind: 'brightness',
          title: tr(`Установить яркость ${targetVal}%`, `Set brightness to ${targetVal}%`),
          subtitle:
            currentBrightness !== null
              ? tr(`Текущая яркость: ${currentBrightness}%`, `Current brightness: ${currentBrightness}%`)
              : tr('Управление яркостью монитора (DDC/CI / WMI)', 'Monitor brightness control (DDC/CI / WMI)'),
          icon: icons.sun(15),
          hint: tr('↵ применить', '↵ apply'),
          run: async () => {
            await applyBrightnessValue(targetVal, true);
          },
        });
      }
    }

    // 6. Быстрые действия острова
    const lowerQ = q.toLowerCase();
    for (const act of getIslandQuickActions()) {
      if (act.title.toLowerCase().includes(lowerQ) || act.keywords.includes(lowerQ)) {
        items.push({
          id: `act-${act.id}`,
          kind: 'action',
          title: act.title,
          subtitle: act.subtitle,
          icon: act.icon,
          hint: tr('↵ открыть', '↵ open'),
          run: async () => {
            await runCommandIslandAction(act.id);
          },
        });
      }
    }

    // 7. Результаты поиска программ и файлов из Rust
    for (const r of searchResults) {
      const isFile = r.kind === 'file';
      items.push({
        id: `sr-${r.path}`,
        kind: isFile ? 'file' : 'app',
        title: r.name,
        subtitle: r.subtitle,
        icon: isFile ? icons.fileText(15) : icons.appFallback(15),
        iconClass: isFile ? 'is-file' : '',
        hint: isFile ? tr('↵ открыть · Ctrl+↵ папка', '↵ open · Ctrl+↵ folder') : tr('↵ запустить', '↵ launch'),
        filePath: r.path,
        run: async (ctrlKey = false) => {
          await launchCommandPath(r.path, isFile && ctrlKey);
        },
      });
    }

    return { items, showBrightnessCard };
  };

  const rebuildAndRender = (): void => {
    const { items, showBrightnessCard } = buildItems();
    currentItems = items;
    if (selectedIdx >= items.length) {
      selectedIdx = Math.max(0, items.length - 1);
    }

    const parts: string[] = [];

    if (showBrightnessCard) {
      const val = currentBrightness ?? 50;
      parts.push(`
        <div class="cmd-brightness-card">
          <div class="cmd-bright-top">
            <span>${tr('Яркость экрана', 'Screen brightness')}</span>
            <span id="cmd-bright-val">${currentBrightness !== null ? `${currentBrightness}%` : '—'}</span>
          </div>
          <input type="range" id="cmd-bright-slider" class="cmd-bright-slider" min="0" max="100" step="5" value="${val}" />
          <div class="cmd-bright-presets">
            ${[25, 50, 75, 100]
              .map(
                (p) =>
                  `<button type="button" class="cmd-bright-btn" data-bright-preset="${p}">${p}%</button>`,
              )
              .join('')}
          </div>
        </div>
      `);
    }

    if (items.length === 0 && !showBrightnessCard) {
      if (!query.trim()) {
        parts.push(`
          <div class="cmd-empty-hints">
            <button type="button" class="cmd-hint-chip" data-fill-query="2+2*5">
              <div class="cmd-hint-chip-title">${tr('Калькулятор', 'Calculator')}</div>
              <div class="cmd-hint-chip-ex">${tr('2+2*5 · 15% от 2400 · sqrt(144)', '2+2*5 · 15% of 2400 · sqrt(144)')}</div>
            </button>
            <button type="button" class="cmd-hint-chip" data-fill-query="${tr('100 usd в rub', '100 usd to eur')}">
              <div class="cmd-hint-chip-title">${tr('Валюты и единицы', 'Currency & units')}</div>
              <div class="cmd-hint-chip-ex">${tr('100$ в руб · 10 км в мили · 512 mb в gb', '100$ to eur · 10 km to mi · 512 mb to gb')}</div>
            </button>
            <button type="button" class="cmd-hint-chip" data-fill-query="${tr('таймер 5 мин чай', 'timer 5m tea')}">
              <div class="cmd-hint-chip-title">${tr('Таймер и напоминание', 'Timer & reminder')}</div>
              <div class="cmd-hint-chip-ex">${tr('таймер 5 мин · напомни через 10 мин ...', 'timer 5m · remind in 10m ...')}</div>
            </button>
            <button type="button" class="cmd-hint-chip" data-fill-query="${tr('яркость', 'brightness')}">
              <div class="cmd-hint-chip-title">${tr('Яркость и поиск', 'Brightness & search')}</div>
              <div class="cmd-hint-chip-ex">${tr('яркость 70 · блокнот · файл отчёт', 'brightness 70 · notepad · file report')}</div>
            </button>
          </div>
        `);
      } else {
        parts.push(`
          <div style="padding:18px;text-align:center;color:rgba(244,244,246,0.45);font-size:12.5px;">
            ${tr(`Ничего не найдено по запросу «${escapeHtml(query.trim())}»`, `Nothing found for "${escapeHtml(query.trim())}"`)}
          </div>
        `);
      }
    } else {
      items.forEach((item, idx) => {
        const sel = idx === selectedIdx ? 'is-selected' : '';
        if (item.kind === 'answer') {
          parts.push(`
            <div class="cmd-answer-card ${sel}" data-cmd-idx="${idx}">
              <div class="cmd-answer-left">
                <div class="cmd-answer-tag">${escapeHtml(item.badge ?? tr('Результат', 'Result'))}</div>
                <div class="cmd-answer-val">${escapeHtml(item.title)}</div>
                <div class="cmd-answer-sub">${escapeHtml(item.subtitle)}</div>
              </div>
              <span class="cmd-kbd">${escapeHtml(item.hint)}</span>
            </div>
          `);
        } else {
          parts.push(`
            <button type="button" class="cmd-item ${sel}" data-cmd-idx="${idx}">
              <span class="cmd-item-icon ${item.iconClass ?? ''}">${item.icon}</span>
              <span class="cmd-item-text">
                <div class="cmd-item-title">${escapeHtml(item.title)}</div>
                <div class="cmd-item-sub">${escapeHtml(item.subtitle)}</div>
              </span>
              <span class="cmd-item-hint">${escapeHtml(item.hint)}</span>
            </button>
          `);
        }
      });
    }

    bodyEl.innerHTML = parts.join('');
    if (!statusMsg) resetFooter();
  };

  const triggerSearch = (): void => {
    if (searchTimer !== null) window.clearTimeout(searchTimer);
    const q = query.trim();
    if (!q) {
      searchResults = [];
      rebuildAndRender();
      return;
    }

    // Если это явная математика, конвертер, таймер или яркость — не тратим время на файловый поиск
    if (
      tryEvaluateMath(q) ||
      tryConvertUnit(q) ||
      parseCurrencyQuery(q) ||
      parseTimerQuery(q) ||
      parseBrightnessQuery(q)
    ) {
      searchResults = [];
      rebuildAndRender();
      return;
    }

    searchTimer = window.setTimeout(() => {
      searchTimer = null;
      void searchCommandItems(q)
        .then((res) => {
          if (query.trim() === q) {
            searchResults = res;
            rebuildAndRender();
          }
        })
        .catch(() => {
          searchResults = [];
        });
    }, 85);
  };

  input.addEventListener('input', () => {
    query = input.value;
    selectedIdx = 0;
    statusMsg = null;
    rebuildAndRender();
    triggerSearch();
  });

  bodyEl.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;

    const fillBtn = target.closest<HTMLButtonElement>('[data-fill-query]');
    if (fillBtn && fillBtn.dataset.fillQuery) {
      query = fillBtn.dataset.fillQuery;
      input.value = query;
      input.focus();
      selectedIdx = 0;
      rebuildAndRender();
      triggerSearch();
      return;
    }

    const brightBtn = target.closest<HTMLButtonElement>('[data-bright-preset]');
    if (brightBtn && brightBtn.dataset.brightPreset) {
      void applyBrightnessValue(Number(brightBtn.dataset.brightPreset), false);
      return;
    }

    const itemEl = target.closest<HTMLElement>('[data-cmd-idx]');
    if (itemEl) {
      const idx = Number(itemEl.dataset.cmdIdx ?? '-1');
      const item = currentItems[idx];
      if (item) {
        void item.run(event.ctrlKey).catch((err) => setStatus(String(err), true));
      }
    }
  });

  bodyEl.addEventListener('input', (event) => {
    const slider = (event.target as HTMLElement).closest<HTMLInputElement>('#cmd-bright-slider');
    if (slider) {
      const valEl = document.getElementById('cmd-bright-val');
      if (valEl) valEl.textContent = `${slider.value}%`;
    }
  });

  bodyEl.addEventListener('change', (event) => {
    const slider = (event.target as HTMLElement).closest<HTMLInputElement>('#cmd-bright-slider');
    if (slider) {
      void applyBrightnessValue(Number(slider.value), false);
    }
  });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      void hideCommandPalette();
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (currentItems.length > 0) {
        selectedIdx = (selectedIdx + 1) % currentItems.length;
        rebuildAndRender();
      }
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (currentItems.length > 0) {
        selectedIdx = (selectedIdx - 1 + currentItems.length) % currentItems.length;
        rebuildAndRender();
      }
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      const item = currentItems[selectedIdx];
      if (item) {
        void item.run(event.ctrlKey).catch((err) => setStatus(String(err), true));
      }
    }
  });

  // Автоматически прячем командную строку при клике мимо окна
  window.addEventListener('blur', () => {
    if (performance.now() - openedAt < 240) return;
    void hideCommandPalette();
  });

  await listenCommandOpened(() => {
    openedAt = performance.now();
    query = '';
    searchResults = [];
    selectedIdx = 0;
    statusMsg = null;
    brightnessFetched = false;
    input.value = '';
    rebuildAndRender();
    window.setTimeout(() => {
      input.focus();
      input.select();
    }, 20);
  });

  await listenTimersUpdated((timers) => {
    activeTimers = timers;
    if (!query.trim() || /^(?:таймер|timer|напомин|remind)/i.test(query.trim())) {
      rebuildAndRender();
    }
  });

  await listenConfigUpdated((nextCfg) => {
    if (nextCfg.accent_color) {
      document.documentElement.style.setProperty('--cmd-accent', nextCfg.accent_color);
    }
    if (setLang(nextCfg.language)) {
      input.placeholder = getInputPlaceholder();
      rebuildAndRender();
    }
  });

  rebuildAndRender();
  input.focus();
}
