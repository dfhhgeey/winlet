import { tr } from '../../core/i18n';
import type {
  CryptoRatesPayload,
  CurrencyRatesPayload,
  PillWidgetsConfig,
  SteamHubPayload,
  TabWidgetInstance,
} from '../../core/types';
import { icons } from '../../ui/icons';
import { getAmbientTracks, type AmbientTrackId } from './ambient';

export interface ShellMacroItem {
  id: string;
  name: string;
  command: string;
  shell?: 'powershell' | 'cmd';
}

export interface WebBookmarkItem {
  id: string;
  title: string;
  url: string;
}

export interface ExtraWidgetsRuntime {
  fxRates: CurrencyRatesPayload | null;
  cryptoRates: CryptoRatesPayload | null;
  fxLoading: boolean;
  genMode: 'pass' | 'uuid' | 'hex';
  genLength: number;
  genIncludeSymbols: boolean;
  genValue: string;
  macroBusyId: string | null;
  ambientTracks: Set<AmbientTrackId>;
  ambientVolume: number;
  steamHub: SteamHubPayload | null;
}

export function generateRandomSecret(
  mode: 'pass' | 'uuid' | 'hex',
  length: number,
  includeSymbols: boolean,
): string {
  if (mode === 'uuid') {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  }

  const bytes = new Uint8Array(Math.max(32, length));
  crypto.getRandomValues(bytes);

  if (mode === 'hex') {
    return Array.from(bytes.slice(0, Math.max(8, Math.round(length / 2))))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  if (mode === 'uuid') {
    const b = bytes.slice(0, 16);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const hex = Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  const base = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const extra = '!@#$%&*-_+=';
  const charset = includeSymbols ? base + extra : base;
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += charset[bytes[i] % charset.length];
  }
  return out;
}

export function createInitialExtraWidgetsRuntime(): ExtraWidgetsRuntime {
  return {
    fxRates: null,
    cryptoRates: null,
    fxLoading: false,
    genMode: 'pass',
    genLength: 16,
    genIncludeSymbols: true,
    genValue: generateRandomSecret('pass', 16, true),
    macroBusyId: null,
    ambientTracks: new Set<AmbientTrackId>(),
    ambientVolume: 45,
    steamHub: null,
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getMacrosFromWidget(widget: TabWidgetInstance): ShellMacroItem[] {
  const raw = widget.settings?.macros;
  if (!Array.isArray(raw)) {
    return [
      { id: 'mc-dns', name: tr('Сброс DNS', 'Flush DNS'), command: 'ipconfig /flushdns', shell: 'cmd' },
      {
        id: 'mc-ip',
        name: tr('Мой внешний IP', 'My Public IP'),
        command: '(Invoke-RestMethod -UseBasicParsing https://api.ipify.org)',
        shell: 'powershell',
      },
    ];
  }
  return raw.filter(
    (m): m is ShellMacroItem =>
      Boolean(m) &&
      typeof m === 'object' &&
      typeof (m as ShellMacroItem).id === 'string' &&
      typeof (m as ShellMacroItem).name === 'string' &&
      typeof (m as ShellMacroItem).command === 'string',
  );
}

export function getBookmarksFromWidget(widget: TabWidgetInstance): WebBookmarkItem[] {
  const raw = widget.settings?.bookmarks;
  if (!Array.isArray(raw)) {
    return [
      { id: 'bm-yt', title: 'YouTube', url: 'https://youtube.com' },
      { id: 'bm-gh', title: 'GitHub', url: 'https://github.com' },
    ];
  }
  return raw.filter(
    (b): b is WebBookmarkItem =>
      Boolean(b) &&
      typeof b === 'object' &&
      typeof (b as WebBookmarkItem).id === 'string' &&
      typeof (b as WebBookmarkItem).url === 'string',
  );
}

function formatCryptoPrice(val: number): string {
  if (val >= 10_000) return `$${(val / 1000).toFixed(1)}k`;
  if (val >= 100) return `$${Math.round(val)}`;
  return `$${val.toFixed(2)}`;
}

/** Компактная строка выбранного курса для Idle-пилюли */
export function formatPillCurrencyBadge(
  pill: PillWidgetsConfig,
  fx: CurrencyRatesPayload | null,
  crypto: CryptoRatesPayload | null,
): string | null {
  if (!pill.show_currency) return null;
  const pair = (pill.currency_pair || 'USD/RUB').toUpperCase();

  if (pair === 'BTC/USD' || pair === 'ETH/USD' || pair === 'TON/USD' || pair === 'SOL/USD') {
    const sym = pair.split('/')[0];
    const price = crypto?.prices_usd?.[sym];
    if (typeof price === 'number' && price > 0) {
      const shortSym = sym === 'BTC' ? '₿' : sym;
      return `${shortSym} ${formatCryptoPrice(price)}`;
    }
    return null;
  }

  const rates = fx?.rates;
  if (!rates) return null;

  if (pair === 'EUR/RUB' && rates.EUR && rates.RUB) {
    return `€ ${(rates.RUB / rates.EUR).toFixed(1)}`;
  }
  if (pair === 'USD/KZT' && rates.KZT) {
    return `$ ${Math.round(rates.KZT)}₸`;
  }
  if (rates.RUB) {
    return `$ ${rates.RUB.toFixed(1)}`;
  }
  return null;
}

// #30 Курсы валют и крипты
export function renderCurrencyRatesWidget(
  widget: TabWidgetInstance,
  rt: ExtraWidgetsRuntime,
  pill: PillWidgetsConfig,
): string {
  const heading = (widget.title || '').trim() || tr('Валюта и крипта', 'Currencies & Crypto');
  const rates = rt.fxRates?.rates;
  const usdRub = rates?.RUB ? rates.RUB.toFixed(2) : '—';
  const eurRub = rates?.RUB && rates?.EUR ? (rates.RUB / rates.EUR).toFixed(2) : '—';
  const cnyRub = rates?.RUB && rates?.CNY ? (rates.RUB / rates.CNY).toFixed(2) : '—';
  const btc = rt.cryptoRates?.prices_usd?.BTC;
  const eth = rt.cryptoRates?.prices_usd?.ETH;
  const ton = rt.cryptoRates?.prices_usd?.TON;

  return `
    <div class="wg-card wg-fx">
      <div class="wg-head">
        <span class="wg-head-title">${icons.activity(13)} ${escapeHtml(heading)}</span>
        <div class="wg-head-actions">
          ${pill.show_currency ? `<span class="wg-fx-pill-tag">${escapeHtml(pill.currency_pair || 'USD/RUB')}</span>` : ''}
          <button type="button" class="wg-icon-btn" data-wg-fx-refresh="${escapeHtml(widget.id)}" title="${tr('Обновить курсы', 'Refresh rates')}">${icons.refresh(11)}</button>
        </div>
      </div>
      <div class="wg-fx-grid">
        <div class="wg-fx-item">
          <span class="wg-fx-sym">USD/RUB</span>
          <span class="wg-fx-val">${usdRub} ₽</span>
        </div>
        <div class="wg-fx-item">
          <span class="wg-fx-sym">EUR/RUB</span>
          <span class="wg-fx-val">${eurRub} ₽</span>
        </div>
        <div class="wg-fx-item">
          <span class="wg-fx-sym">CNY/RUB</span>
          <span class="wg-fx-val">${cnyRub} ₽</span>
        </div>
        <div class="wg-fx-item is-crypto">
          <span class="wg-fx-sym">BTC</span>
          <span class="wg-fx-val">${typeof btc === 'number' ? formatCryptoPrice(btc) : '—'}</span>
        </div>
        <div class="wg-fx-item is-crypto">
          <span class="wg-fx-sym">ETH</span>
          <span class="wg-fx-val">${typeof eth === 'number' ? formatCryptoPrice(eth) : '—'}</span>
        </div>
        <div class="wg-fx-item is-crypto">
          <span class="wg-fx-sym">TON</span>
          <span class="wg-fx-val">${typeof ton === 'number' ? formatCryptoPrice(ton) : '—'}</span>
        </div>
      </div>
    </div>
  `;
}

// #36 Генератор паролей и UUID
export function renderPassUuidWidget(
  widget: TabWidgetInstance,
  rt: ExtraWidgetsRuntime,
): string {
  const heading = (widget.title || '').trim() || tr('Пароли и UUID', 'Passwords & UUID');
  const lens = [12, 16, 24];

  return `
    <div class="wg-card wg-gen">
      <div class="wg-head">
        <span class="wg-head-title">${icons.sparkles(13)} ${escapeHtml(heading)}</span>
        <div class="wg-head-actions">
          <button type="button" class="wg-mini-pill ${rt.genMode === 'pass' ? 'is-active' : ''}" data-wg-gen-mode="pass">Pass</button>
          <button type="button" class="wg-mini-pill ${rt.genMode === 'uuid' ? 'is-active' : ''}" data-wg-gen-mode="uuid">UUID</button>
          <button type="button" class="wg-mini-pill ${rt.genMode === 'hex' ? 'is-active' : ''}" data-wg-gen-mode="hex">HEX</button>
        </div>
      </div>
      <div class="wg-gen-out-row">
        <button
          type="button"
          class="wg-gen-value"
          data-wg-gen-copy="${escapeHtml(widget.id)}"
          title="${tr('Нажмите, чтобы скопировать', 'Click to copy')}"
        >${escapeHtml(rt.genValue)}</button>
        <button type="button" class="wg-icon-btn" data-wg-gen-next="${escapeHtml(widget.id)}" title="${tr('Сгенерировать новый', 'Generate new')}">${icons.refresh(11)}</button>
        <button type="button" class="wg-icon-btn" data-wg-gen-copy="${escapeHtml(widget.id)}" title="${tr('Копировать', 'Copy')}">${icons.copy(11)}</button>
      </div>
      ${
        rt.genMode !== 'uuid'
          ? `
        <div class="wg-gen-opts">
          ${lens
            .map(
              (l) => `
            <button type="button" class="wg-mini-pill ${rt.genLength === l ? 'is-active' : ''}" data-wg-gen-len="${l}">${l}</button>
          `,
            )
            .join('')}
          ${
            rt.genMode === 'pass'
              ? `<button type="button" class="wg-mini-pill ${rt.genIncludeSymbols ? 'is-active' : ''}" data-wg-gen-sym="${escapeHtml(widget.id)}" title="${tr('Спецсимволы', 'Special symbols')}">!@#</button>`
              : ''
          }
        </div>
      `
          : ''
      }
    </div>
  `;
}

// #40 Shell-макросы / скрипты в 1 клик
export function renderShellMacrosWidget(
  widget: TabWidgetInstance,
  rt: ExtraWidgetsRuntime,
): string {
  const heading = (widget.title || '').trim() || tr('Shell-макросы', 'Shell Macros');
  const macros = getMacrosFromWidget(widget);

  const rowsHtml =
    macros.length > 0
      ? macros
          .map((m) => {
            const busy = rt.macroBusyId === m.id;
            return `
              <div class="wg-macro-row">
                <button
                  type="button"
                  class="wg-macro-run"
                  data-wg-macro-run="${escapeHtml(widget.id)}:${escapeHtml(m.id)}"
                  title="${escapeHtml(m.command)}"
                  ${busy ? 'disabled' : ''}
                >
                  ${icons.play(11)}
                  <span class="wg-macro-name">${escapeHtml(m.name)}</span>
                  <span class="wg-macro-sh">${m.shell === 'cmd' ? 'CMD' : 'PS'}</span>
                </button>
                <button
                  type="button"
                  class="wg-mini-del"
                  data-wg-macro-del="${escapeHtml(widget.id)}:${escapeHtml(m.id)}"
                  title="${tr('Удалить', 'Delete')}"
                >×</button>
              </div>
            `;
          })
          .join('')
      : `<div class="wg-muted">${tr('Добавьте скрипт ниже', 'Add a script below')}</div>`;

  return `
    <div class="wg-card wg-macros">
      <div class="wg-head">
        <span class="wg-head-title">${icons.terminal(13)} ${escapeHtml(heading)}</span>
      </div>
      <div class="wg-macro-list">${rowsHtml}</div>
      <div class="wg-inline-add wg-macro-add">
        <input
          type="text"
          class="wg-input widget-focus-input wg-macro-in-name"
          data-wg-macro-name="${escapeHtml(widget.id)}"
          placeholder="${tr('Имя...', 'Name...')}"
        />
        <input
          type="text"
          class="wg-input widget-focus-input"
          data-wg-macro-cmd="${escapeHtml(widget.id)}"
          placeholder="${tr('Команда...', 'Command...')}"
        />
        <button type="button" class="wg-btn-sm" data-wg-macro-add="${escapeHtml(widget.id)}" title="${tr('Добавить', 'Add')}">+</button>
      </div>
    </div>
  `;
}

// #41 Эмбиент-шум (Web Audio API)
export function renderAmbientNoiseWidget(
  widget: TabWidgetInstance,
  rt: ExtraWidgetsRuntime,
): string {
  const heading = (widget.title || '').trim() || tr('Эмбиент-шум', 'Ambient Sounds');
  const anyPlaying = rt.ambientTracks.size > 0;

  return `
    <div class="wg-card wg-ambient ${anyPlaying ? 'is-playing' : ''}">
      <div class="wg-head">
        <span class="wg-head-title">${icons.music(13)} ${escapeHtml(heading)}</span>
        <div class="wg-head-actions">
          <span class="wg-head-val" data-wg-ambient-pct>${rt.ambientVolume}%</span>
          ${
            anyPlaying
              ? `<button type="button" class="wg-link-btn" data-wg-ambient-stop="${escapeHtml(widget.id)}">${tr('Стоп', 'Stop')}</button>`
              : ''
          }
        </div>
      </div>
      <div class="wg-ambient-tracks">
        ${getAmbientTracks().map(
          (t) => `
          <button
            type="button"
            class="wg-chip-btn ${rt.ambientTracks.has(t.id) ? 'is-active' : ''}"
            data-wg-ambient-toggle="${t.id}"
          >${t.label}</button>
        `,
        ).join('')}
      </div>
      <input
        type="range"
        min="0"
        max="100"
        class="ctrl-range wg-ambient-vol"
        data-wg-ambient-vol="${escapeHtml(widget.id)}"
        value="${rt.ambientVolume}"
        style="--pct:${rt.ambientVolume}%"
      />
    </div>
  `;
}

// #42 Быстрые веб-закладки
export function renderWebBookmarksWidget(widget: TabWidgetInstance): string {
  const heading = (widget.title || '').trim() || tr('Закладки', 'Bookmarks');
  const list = getBookmarksFromWidget(widget);

  const itemsHtml =
    list.length > 0
      ? list
          .map(
            (b) => `
            <div class="wg-bm-chip">
              <button
                type="button"
                class="wg-bm-link"
                data-wg-open-path="${escapeHtml(b.url)}"
                title="${escapeHtml(b.url)}"
              >
                ${icons.externalLink(11)}
                <span>${escapeHtml(b.title)}</span>
              </button>
              <button
                type="button"
                class="wg-mini-del"
                data-wg-bm-del="${escapeHtml(widget.id)}:${escapeHtml(b.id)}"
                title="${tr('Удалить', 'Delete')}"
              >×</button>
            </div>
          `,
          )
          .join('')
      : `<div class="wg-muted">${tr('Добавьте ссылку ниже', 'Add a link below')}</div>`;

  return `
    <div class="wg-card wg-bookmarks">
      <div class="wg-head">
        <span class="wg-head-title">${icons.link(13)} ${escapeHtml(heading)}</span>
      </div>
      <div class="wg-bm-list">${itemsHtml}</div>
      <div class="wg-inline-add">
        <input
          type="text"
          class="wg-input widget-focus-input"
          data-wg-bm-url="${escapeHtml(widget.id)}"
          placeholder="${tr('https://сайт или имя:url', 'https://site or label:url')}"
        />
        <button type="button" class="wg-btn-sm" data-wg-bm-add="${escapeHtml(widget.id)}" title="${tr('Добавить', 'Add')}">+</button>
      </div>
    </div>
  `;
}

// #44 Мини-хаб Steam
export function renderSteamHubWidget(
  widget: TabWidgetInstance,
  rt: ExtraWidgetsRuntime,
): string {
  const heading = (widget.title || '').trim() || tr('Мини-хаб Steam', 'Steam Mini Hub');
  const hub = rt.steamHub;
  const gbUnit = tr('ГБ', 'GB');

  const listHtml = !hub
    ? `<div class="wg-muted">${tr('Сканирование библиотеки Steam…', 'Scanning Steam library…')}</div>`
    : !hub.installed
      ? `<div class="wg-muted">${tr('Steam не найден на этом ПК', 'Steam not found on this PC')}</div>`
      : hub.games.length === 0
        ? `<div class="wg-muted">${tr('Установленных игр не найдено', 'No installed games found')}</div>`
        : hub.games
            .map((g) => {
              const isRunning = hub.running_app_id > 0 && g.app_id === hub.running_app_id;
              return `
                <button
                  type="button"
                  class="wg-steam-row ${isRunning ? 'is-running' : ''}"
                  data-wg-open-path="steam://rungameid/${g.app_id}"
                  title="${tr('Запустить', 'Launch')} ${escapeHtml(g.name)} (${g.size_gb} ${gbUnit})"
                >
                  <span class="wg-steam-play">${icons.play(10)}</span>
                  <span class="wg-steam-name">${escapeHtml(g.name)}</span>
                  <span class="wg-steam-meta">${isRunning ? tr('Играет', 'Playing') : `${g.size_gb} ${gbUnit}`}</span>
                </button>
              `;
            })
            .join('');

  return `
    <div class="wg-card wg-steam">
      <div class="wg-head">
        <span class="wg-head-title">${icons.gamepad(13)} ${escapeHtml(heading)}</span>
        <div class="wg-head-actions">
          <button type="button" class="wg-link-btn" data-wg-open-path="steam://open/games" title="${tr('Открыть библиотеку Steam', 'Open Steam Library')}">${tr('Библиотека', 'Library')}</button>
          <button type="button" class="wg-icon-btn" data-wg-steam-refresh="${escapeHtml(widget.id)}" title="${tr('Обновить список', 'Refresh list')}">${icons.refresh(11)}</button>
        </div>
      </div>
      <div class="wg-steam-list">${listHtml}</div>
    </div>
  `;
}
