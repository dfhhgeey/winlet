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

export const SOURCE_LANGS: LangOption[] = [
  { code: 'auto', short: 'Авто', label: 'Автоопределение' },
  { code: 'ru', short: 'RU', label: 'Русский' },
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

export const TARGET_LANGS: LangOption[] = [
  { code: 'auto', short: 'RU↔EN', label: 'Авто (RU ↔ EN)' },
  { code: 'ru', short: 'RU', label: 'Русский' },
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

interface ToolChipDef {
  id: TextTransformId;
  label: string;
  title: string;
}

const TOOL_CHIPS: ToolChipDef[] = [
  { id: 'upper', label: 'ВЕРХНИЙ', title: 'Перевести весь текст в ВЕРХНИЙ РЕГИСТР' },
  { id: 'lower', label: 'нижний', title: 'Перевести весь текст в нижний регистр' },
  { id: 'title', label: 'Каждое Слово', title: 'Заглавная буква в каждом слове' },
  { id: 'sentence', label: 'Предложение', title: 'Как в предложении (заглавная после точки)' },
  { id: 'strip_breaks', label: 'Убрать переносы', title: 'Склеить все строки в одну через пробел' },
  { id: 'strip_spaces', label: 'Лишние пробелы', title: 'Убрать повторные пробелы и отступы по краям' },
  { id: 'strip_empty_lines', label: 'Пустые строки', title: 'Удалить все пустые строки' },
  { id: 'sort_lines', label: 'Сортировка', title: 'Отсортировать строки (А→Я / Я→А)' },
  { id: 'dedupe_lines', label: 'Без дублей', title: 'Удалить повторяющиеся строки' },
  { id: 'json_pretty', label: 'JSON формат', title: 'Красиво отформатировать JSON (отступы 2 пробела)' },
  { id: 'json_minify', label: 'JSON в строку', title: 'Свернуть JSON в одну компактную строку' },
  { id: 'b64_encode', label: 'Base64 кодир.', title: 'Закодировать текст в Base64 (UTF-8)' },
  { id: 'b64_decode', label: 'Base64 декодир.', title: 'Декодировать текст из Base64 (UTF-8)' },
  { id: 'translit', label: 'Транслит RU↔EN', title: 'Транслитерация кириллица ↔ латиница' },
  { id: 'fix_layout', label: 'Раскладка', title: 'Исправить раскладку: «ghbdtn» → «привет» и обратно' },
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getLangShortLabel(code: string, list: LangOption[]): string {
  const found = list.find((l) => l.code.toLowerCase() === code.toLowerCase());
  return found ? found.short : code.toUpperCase();
}

export function formatTextStatsLabel(text: string): string {
  const { chars, words, lines } = countTextStats(text);
  return `${chars} симв · ${words} сл · ${lines} стр`;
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
  const srcLabel = getLangShortLabel(ui.sourceLang, SOURCE_LANGS);
  const tgtLabel = getLangShortLabel(ui.targetLang, TARGET_LANGS);
  const canSwap = ui.sourceLang !== 'auto' && ui.targetLang !== 'auto';

  const statusHtml = ui.status
    ? `<div id="text-tools-status" class="text-status-banner is-${ui.status.kind}">${escapeHtml(ui.status.message)}</div>`
    : `<div id="text-tools-status" class="text-status-banner is-hidden"></div>`;

  const chipsHtml = TOOL_CHIPS.map(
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
            title="Перевести текст одной кнопкой"
          >
            <span class="text-btn-icon ${ui.translating ? 'is-spin' : ''}">
              ${ui.translating ? icons.loader(13) : icons.languages(13)}
            </span>
            <span>${ui.translating ? 'Перевод…' : 'Перевести'}</span>
          </button>

          <div class="text-lang-wrap">
            <button
              type="button"
              class="text-lang-pill ${ui.openLangMenu === 'source' ? 'is-open' : ''}"
              data-lang-toggle="source"
              title="Исходный язык"
            >
              <span>${escapeHtml(srcLabel)}</span>
              ${icons.chevronDown(11)}
            </button>
            ${ui.openLangMenu === 'source' ? renderLangDropdown('source', SOURCE_LANGS, ui.sourceLang) : ''}
          </div>

          <button
            type="button"
            id="btn-text-lang-swap"
            class="text-icon-btn"
            ${canSwap ? '' : 'disabled'}
            title="Поменять языки местами"
          >
            ${icons.arrowLeftRight(12)}
          </button>

          <div class="text-lang-wrap">
            <button
              type="button"
              class="text-lang-pill ${ui.openLangMenu === 'target' ? 'is-open' : ''}"
              data-lang-toggle="target"
              title="Целевой язык"
            >
              <span>${escapeHtml(tgtLabel)}</span>
              ${icons.chevronDown(11)}
            </button>
            ${ui.openLangMenu === 'target' ? renderLangDropdown('target', TARGET_LANGS, ui.targetLang) : ''}
          </div>
        </div>

        <div class="text-top-right">
          <button
            type="button"
            id="btn-text-voice"
            class="text-subtle-btn"
            title="Голосовой ввод прямо в редактор (Windows Voice Typing)"
          >
            ${icons.mic(13)}
            <span>Голос</span>
          </button>

          <button
            type="button"
            id="btn-text-ocr"
            class="text-subtle-btn"
            title="Распознать текст с экрана (Windows OCR)"
          >
            ${icons.scanText(13)}
            <span>С экрана</span>
          </button>

          <button
            type="button"
            id="btn-text-undo"
            class="text-subtle-btn"
            ${canUndo ? '' : 'disabled'}
            title="Отменить последнее действие (${ui.undoStack.length})"
          >
            ${icons.undo(13)}
            <span>Отменить</span>
          </button>

          <span id="text-tools-stats" class="text-stats-pill">${formatTextStatsLabel(ui.text)}</span>
        </div>
      </div>

      <div class="text-editor-wrap">
        <textarea
          id="text-tools-editor"
          class="text-editor-textarea"
          placeholder="Введите или вставьте текст, либо захватите область с экрана (OCR)…"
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
            title="Скопировать текст в буфер обмена"
          >
            ${icons.copy(13)}
            <span>Копировать результат</span>
          </button>

          <button
            type="button"
            id="btn-text-paste-from"
            class="text-action-btn"
            title="Вставить текст из системного буфера обмена"
          >
            ${icons.clipboardPaste(13)}
            <span>Вставить из буфера</span>
          </button>

          <button
            type="button"
            id="btn-text-clear"
            class="text-action-btn is-danger"
            ${hasText ? '' : 'disabled'}
            title="Очистить поле редактора"
          >
            ${icons.trash(13)}
            <span>Очистить</span>
          </button>
        </div>

        <button
          type="button"
          id="btn-text-paste-window"
          class="text-action-btn is-accent"
          ${hasText ? '' : 'disabled'}
          title="Вставить результат в предыдущее активное окно (Ctrl+V)"
        >
          ${icons.cornerDownLeft(13)}
          <span>Вставить в окно</span>
        </button>
      </div>
    </div>
  `;
}

export { applyTextTransform, countTextStats, type TextTransformId } from './transforms';
