import { tr } from '../../core/i18n';
import { icons } from '../../ui/icons';
import { countTextStats, type TextTransformId } from './transforms';

export interface TextToolsStatus {
  kind: 'info' | 'success' | 'error';
  message: string;
}

export interface TextToolsUiState {
  text: string;
  undoStack: string[];
  lastProgrammaticText: string | null;
  sourceLang: string;
  targetLang: string;
  openLangMenu: 'source' | 'target' | null;
  translating: boolean;
  status: TextToolsStatus | null;
}

export interface LangOption {
  code: string;
  short: string;
  label: string;
}

export function getSourceLangs(): LangOption[] {
  return [
    { code: 'auto', short: tr('Авто', 'Auto'), label: tr('Автоопределение', 'Auto-detect') },
    { code: 'ru', short: 'RU', label: tr('Русский', 'Russian') },
    { code: 'en', short: 'EN', label: 'English' },
    { code: 'de', short: 'DE', label: 'Deutsch' },
    { code: 'fr', short: 'FR', label: 'Français' },
    { code: 'es', short: 'ES', label: 'Español' },
    { code: 'it', short: 'IT', label: 'Italiano' },
    { code: 'uk', short: 'UK', label: 'Українська' },
    { code: 'pl', short: 'PL', label: 'Polski' },
    { code: 'tr', short: 'TR', label: 'Türkçe' },
    { code: 'zh-CN', short: 'ZH', label: '中文' },
    { code: 'ja', short: 'JA', label: '日本語' },
    { code: 'ko', short: 'KO', label: '한국어' },
  ];
}

export function getTargetLangs(): LangOption[] {
  return [
    { code: 'auto', short: 'RU↔EN', label: tr('Авто (RU ↔ EN)', 'Auto (RU ↔ EN)') },
    { code: 'ru', short: 'RU', label: tr('Русский', 'Russian') },
    { code: 'en', short: 'EN', label: 'English' },
    { code: 'de', short: 'DE', label: 'Deutsch' },
    { code: 'fr', short: 'FR', label: 'Français' },
    { code: 'es', short: 'ES', label: 'Español' },
    { code: 'it', short: 'IT', label: 'Italiano' },
    { code: 'uk', short: 'UK', label: 'Українська' },
    { code: 'pl', short: 'PL', label: 'Polski' },
    { code: 'tr', short: 'TR', label: 'Türkçe' },
    { code: 'zh-CN', short: 'ZH', label: '中文' },
    { code: 'ja', short: 'JA', label: '日本語' },
    { code: 'ko', short: 'KO', label: '한국어' },
  ];
}

export const SOURCE_LANGS: LangOption[] = getSourceLangs();
export const TARGET_LANGS: LangOption[] = getTargetLangs();

interface ToolChipDef {
  id: TextTransformId;
  label: string;
  title: string;
}

function getToolChips(): ToolChipDef[] {
  return [
    { id: 'upper', label: tr('ВЕРХНИЙ', 'UPPER'), title: tr('Перевести весь текст в ВЕРХНИЙ РЕГИСТР', 'Convert all text to UPPERCASE') },
    { id: 'lower', label: tr('нижний', 'lower'), title: tr('Перевести весь текст в нижний регистр', 'Convert all text to lowercase') },
    { id: 'title', label: tr('Каждое Слово', 'Title Case'), title: tr('Заглавная буква в каждом слове', 'Capitalize Every Word') },
    { id: 'sentence', label: tr('Предложение', 'Sentence case'), title: tr('Как в предложении (заглавная после точки)', 'Capitalize first letter of sentences') },
    { id: 'strip_breaks', label: tr('Убрать переносы', 'Join lines'), title: tr('Склеить все строки в одну через пробел', 'Join all lines into one with spaces') },
    { id: 'strip_spaces', label: tr('Лишние пробелы', 'Trim spaces'), title: tr('Убрать повторные пробелы и отступы по краям', 'Collapse extra spaces and trim edges') },
    { id: 'strip_empty_lines', label: tr('Пустые строки', 'Drop empty'), title: tr('Удалить все пустые строки', 'Remove all empty lines') },
    { id: 'sort_lines', label: tr('Сортировка', 'Sort lines'), title: tr('Отсортировать строки (А→Я / Я→А)', 'Sort lines (A→Z / Z→A)') },
    { id: 'dedupe_lines', label: tr('Без дублей', 'Dedupe lines'), title: tr('Удалить повторяющиеся строки', 'Remove duplicate lines') },
    { id: 'json_pretty', label: tr('JSON формат', 'JSON format'), title: tr('Красиво отформатировать JSON (отступы 2 пробела)', 'Pretty-print JSON (2-space indent)') },
    { id: 'json_minify', label: tr('JSON в строку', 'JSON minify'), title: tr('Свернуть JSON в одну компактную строку', 'Minify JSON to a single line') },
    { id: 'b64_encode', label: tr('Base64 кодир.', 'Base64 encode'), title: tr('Закодировать текст в Base64 (UTF-8)', 'Encode text to Base64 (UTF-8)') },
    { id: 'b64_decode', label: tr('Base64 декодир.', 'Base64 decode'), title: tr('Декодировать текст из Base64 (UTF-8)', 'Decode Base64 text (UTF-8)') },
    { id: 'translit', label: tr('Транслит RU↔EN', 'Translit RU↔EN'), title: tr('Транслитерация кириллица ↔ латиница', 'Cyrillic ↔ Latin transliteration') },
    { id: 'fix_layout', label: tr('Раскладка', 'Fix layout'), title: tr('Исправить раскладку: «ghbdtn» → «привет» и обратно', 'Fix mistyped keyboard layout (QWERTY ↔ ЙЦУКЕН)') },
  ];
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getLangShortLabel(code: string, list: LangOption[]): string {
  if (code.toLowerCase() === 'auto' && list === SOURCE_LANGS) {
    return tr('Авто', 'Auto');
  }
  const found = list.find((l) => l.code.toLowerCase() === code.toLowerCase());
  return found ? found.short : code.toUpperCase();
}

export function formatTextStatsLabel(text: string): string {
  const { chars, words, lines } = countTextStats(text);
  return `${chars} ${tr('симв', 'ch')} · ${words} ${tr('сл', 'wd')} · ${lines} ${tr('стр', 'ln')}`;
}

function renderLangDropdown(
  kind: 'source' | 'target',
  options: LangOption[],
  selectedCode: string,
): string {
  return `
    <div class="text-lang-popover" data-lang-popover="${kind}">
      ${options
        .map(
          (opt) => `
            <button
              type="button"
              class="text-lang-option ${opt.code === selectedCode ? 'is-selected' : ''}"
              data-lang-pick="${kind}"
              data-lang-code="${opt.code}"
            >
              <span class="text-lang-opt-code">${opt.short}</span>
              <span class="text-lang-opt-name">${opt.label}</span>
            </button>
          `,
        )
        .join('')}
    </div>
  `;
}

// Отрисовывает вкладку «Текст»: переводчик, редактор, чипы инструментов и нижнюю панель действий
export function renderTextToolsTab(ui: TextToolsUiState): string {
  const hasText = ui.text.length > 0;
  const canUndo = ui.undoStack.length > 0;
  const sourceLangs = getSourceLangs();
  const targetLangs = getTargetLangs();
  const srcLabel = getLangShortLabel(ui.sourceLang, sourceLangs);
  const tgtLabel = getLangShortLabel(ui.targetLang, targetLangs);
  const canSwap = ui.sourceLang !== 'auto' && ui.targetLang !== 'auto';

  const statusHtml = ui.status
    ? `<div id="text-tools-status" class="text-status-banner is-${ui.status.kind}">${escapeHtml(ui.status.message)}</div>`
    : `<div id="text-tools-status" class="text-status-banner is-hidden"></div>`;

  const chipsHtml = getToolChips().map(
    (chip) => `
      <button
        type="button"
        class="text-chip"
        data-text-transform="${chip.id}"
        title="${escapeHtml(chip.title)}"
      >${chip.label}</button>
    `,
  ).join('');

  return `
    <div class="tab-panel tab-text-tools" data-tab="text">
      <div class="text-top-bar">
        <div class="text-translate-group">
          <button
            type="button"
            id="btn-text-translate"
            class="text-primary-btn ${ui.translating ? 'is-busy' : ''}"
            ${ui.translating ? 'disabled' : ''}
            title="${tr('Перевести текст одной кнопкой', 'Translate text in one click')}"
          >
            <span class="text-btn-icon ${ui.translating ? 'is-spin' : ''}">
              ${ui.translating ? icons.loader(13) : icons.languages(13)}
            </span>
            <span>${ui.translating ? tr('Перевод…', 'Translating…') : tr('Перевести', 'Translate')}</span>
          </button>

          <div class="text-lang-wrap">
            <button
              type="button"
              class="text-lang-pill ${ui.openLangMenu === 'source' ? 'is-open' : ''}"
              data-lang-toggle="source"
              title="${tr('Исходный язык', 'Source language')}"
            >
              <span>${escapeHtml(srcLabel)}</span>
              ${icons.chevronDown(11)}
            </button>
            ${ui.openLangMenu === 'source' ? renderLangDropdown('source', sourceLangs, ui.sourceLang) : ''}
          </div>

          <button
            type="button"
            id="btn-text-lang-swap"
            class="text-icon-btn"
            ${canSwap ? '' : 'disabled'}
            title="${tr('Поменять языки местами', 'Swap languages')}"
          >
            ${icons.arrowLeftRight(12)}
          </button>

          <div class="text-lang-wrap">
            <button
              type="button"
              class="text-lang-pill ${ui.openLangMenu === 'target' ? 'is-open' : ''}"
              data-lang-toggle="target"
              title="${tr('Целевой язык', 'Target language')}"
            >
              <span>${escapeHtml(tgtLabel)}</span>
              ${icons.chevronDown(11)}
            </button>
            ${ui.openLangMenu === 'target' ? renderLangDropdown('target', targetLangs, ui.targetLang) : ''}
          </div>
        </div>

        <div class="text-top-right">
          <button
            type="button"
            id="btn-text-voice"
            class="text-subtle-btn"
            title="${tr('Голосовой ввод прямо в редактор (Windows Voice Typing)', 'Dictate into editor (Windows Voice Typing)')}"
          >
            ${icons.mic(13)}
            <span>${tr('Голос', 'Voice')}</span>
          </button>

          <button
            type="button"
            id="btn-text-ocr"
            class="text-subtle-btn"
            title="${tr('Распознать текст с экрана (Windows OCR)', 'Capture text from screen (Windows OCR)')}"
          >
            ${icons.scanText(13)}
            <span>${tr('С экрана', 'OCR')}</span>
          </button>

          <button
            type="button"
            id="btn-text-undo"
            class="text-subtle-btn"
            ${canUndo ? '' : 'disabled'}
            title="${tr('Отменить последнее действие', 'Undo last action')} (${ui.undoStack.length})"
          >
            ${icons.undo(13)}
            <span>${tr('Отменить', 'Undo')}</span>
          </button>

          <span id="text-tools-stats" class="text-stats-pill">${formatTextStatsLabel(ui.text)}</span>
        </div>
      </div>

      <div class="text-editor-wrap">
        <textarea
          id="text-tools-editor"
          class="text-editor-textarea"
          placeholder="${tr('Введите или вставьте текст, либо захватите область с экрана (OCR)…', 'Type or paste text, or capture a region from screen (OCR)…')}"
          spellcheck="false"
        >${escapeHtml(ui.text)}</textarea>
        ${statusHtml}
      </div>

      <div class="text-chips-grid">
        ${chipsHtml}
      </div>

      <div class="text-bottom-bar">
        <div class="text-bottom-left">
          <button
            type="button"
            id="btn-text-copy"
            class="text-action-btn"
            ${hasText ? '' : 'disabled'}
            title="${tr('Скопировать текст в буфер обмена', 'Copy text to clipboard')}"
          >
            ${icons.copy(13)}
            <span>${tr('Копировать результат', 'Copy result')}</span>
          </button>

          <button
            type="button"
            id="btn-text-paste-from"
            class="text-action-btn"
            title="${tr('Вставить текст из системного буфера обмена', 'Paste text from system clipboard')}"
          >
            ${icons.clipboardPaste(13)}
            <span>${tr('Вставить из буфера', 'Paste clipboard')}</span>
          </button>

          <button
            type="button"
            id="btn-text-clear"
            class="text-action-btn is-danger"
            ${hasText ? '' : 'disabled'}
            title="${tr('Очистить поле редактора', 'Clear editor')}"
          >
            ${icons.trash(13)}
            <span>${tr('Очистить', 'Clear')}</span>
          </button>
        </div>

        <button
          type="button"
          id="btn-text-paste-window"
          class="text-action-btn is-accent"
          ${hasText ? '' : 'disabled'}
          title="${tr('Вставить результат в предыдущее активное окно (Ctrl+V)', 'Paste result into previous active window (Ctrl+V)')}"
        >
          ${icons.cornerDownLeft(13)}
          <span>${tr('Вставить в окно', 'Paste to window')}</span>
        </button>
      </div>
    </div>
  `;
}

export { applyTextTransform, countTextStats, type TextTransformId } from './transforms';
