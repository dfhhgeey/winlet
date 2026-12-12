import { tr } from '../../core/i18n';

export type TextTransformId =
  | 'upper'
  | 'lower'
  | 'title'
  | 'sentence'
  | 'strip_breaks'
  | 'strip_spaces'
  | 'strip_empty_lines'
  | 'sort_lines'
  | 'dedupe_lines'
  | 'json_pretty'
  | 'json_minify'
  | 'b64_encode'
  | 'b64_decode'
  | 'translit'
  | 'fix_layout';

export interface TextStats {
  chars: number;
  words: number;
  lines: number;
}

export interface TransformResult {
  ok: boolean;
  text: string;
  message: string;
  changed: boolean;
}

// Подсчитывает количество символов, слов и строк в тексте
export function countTextStats(text: string): TextStats {
  const chars = text.length;
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const lines = text.length === 0 ? 0 : text.split(/\r\n|\r|\n/).length;
  return { chars, words, lines };
}

function toTitleCase(text: string): string {
  const lower = text.toLocaleLowerCase('ru-RU');
  return lower.replace(
    /(^|[\s\-—–/(\["«'„.,;:!?])(\p{L})/gu,
    (_m, sep: string, ch: string) => `${sep}${ch.toLocaleUpperCase('ru-RU')}`,
  );
}

function toSentenceCase(text: string): string {
  const lower = text.toLocaleLowerCase('ru-RU');
  return lower.replace(
    /(^\s*|[.!?…]\s+|\r?\n\s*)(["«'(\[]*)(\p{L})/gu,
    (_m, prefix: string, quotes: string, ch: string) =>
      `${prefix}${quotes}${ch.toLocaleUpperCase('ru-RU')}`,
  );
}

function removeLineBreaks(text: string): string {
  return text
    .replace(/\r\n|\r|\n/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function removeExtraSpaces(text: string): string {
  return text
    .split(/\r\n|\r|\n/)
    .map((line) => line.replace(/[ \t\u00A0]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function removeEmptyLines(text: string): string {
  return text
    .split(/\r\n|\r|\n/)
    .filter((line) => line.trim().length > 0)
    .join('\n');
}

const LINE_COLLATOR = new Intl.Collator('ru', {
  numeric: true,
  sensitivity: 'base',
});

function sortLinesSmart(text: string): { text: string; desc: boolean } {
  const lines = text.split(/\r\n|\r|\n/);
  const asc = [...lines].sort((a, b) => LINE_COLLATOR.compare(a, b));
  const alreadyAsc = asc.every((line, idx) => line === lines[idx]);
  if (alreadyAsc && lines.length > 1) {
    const desc = [...asc].reverse();
    return { text: desc.join('\n'), desc: true };
  }
  return { text: asc.join('\n'), desc: false };
}

function dedupeLines(text: string): { text: string; removed: number } {
  const lines = text.split(/\r\n|\r|\n/);
  const seen = new Set<string>();
  const unique: string[] = [];
  let removed = 0;

  for (const line of lines) {
    if (seen.has(line)) {
      removed += 1;
    } else {
      seen.add(line);
      unique.push(line);
    }
  }
  return { text: unique.join('\n'), removed };
}

function formatJsonError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return `${tr('Некорректный JSON', 'Invalid JSON')}: ${raw}`;
}

function encodeBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function decodeBase64Utf8(raw: string): string {
  let cleaned = raw.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!cleaned) {
    throw new Error(tr('Пустая строка Base64', 'Empty Base64 input'));
  }
  const mod = cleaned.length % 4;
  if (mod === 1) {
    throw new Error(tr('Некорректная длина строки Base64', 'Invalid Base64 string length'));
  }
  if (mod > 0) {
    cleaned += '='.repeat(4 - mod);
  }
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(cleaned)) {
    throw new Error(tr('Строка содержит недопустимые символы Base64', 'Invalid Base64 characters'));
  }

  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

// --- Транслитерация RU ↔ EN ---

const RU_TO_EN_MAP: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'yo',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

const EN_TO_RU_MULTI: Array<[string, string]> = [
  ['shch', 'щ'],
  ['sch', 'щ'],
  ['zh', 'ж'],
  ['kh', 'х'],
  ['ts', 'ц'],
  ['ch', 'ч'],
  ['sh', 'ш'],
  ['yo', 'ё'],
  ['jo', 'ё'],
  ['yu', 'ю'],
  ['ju', 'ю'],
  ['ya', 'я'],
  ['ja', 'я'],
  ['ye', 'е'],
  ['je', 'е'],
];

const EN_TO_RU_SINGLE: Record<string, string> = {
  a: 'а',
  b: 'б',
  c: 'к',
  d: 'д',
  e: 'е',
  f: 'ф',
  g: 'г',
  h: 'х',
  i: 'и',
  j: 'й',
  k: 'к',
  l: 'л',
  m: 'м',
  n: 'н',
  o: 'о',
  p: 'п',
  q: 'к',
  r: 'р',
  s: 'с',
  t: 'т',
  u: 'у',
  v: 'в',
  w: 'в',
  x: 'кс',
  y: 'ы',
  z: 'з',
};

function isUpperLetter(ch: string | undefined): boolean {
  if (!ch) return false;
  return ch !== ch.toLowerCase() && ch === ch.toUpperCase();
}

function translitRuToEn(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const lower = ch.toLowerCase();
    const mapped = RU_TO_EN_MAP[lower];
    if (mapped === undefined) {
      out += ch;
      continue;
    }
    if (!mapped) {
      continue;
    }
    if (isUpperLetter(ch)) {
      const nextIsUpper = isUpperLetter(text[i + 1]);
      const prevIsUpper = isUpperLetter(text[i - 1]);
      if (mapped.length > 1 && (nextIsUpper || (!text[i + 1] && prevIsUpper))) {
        out += mapped.toUpperCase();
      } else {
        out += mapped[0].toUpperCase() + mapped.slice(1);
      }
    } else {
      out += mapped;
    }
  }
  return out;
}

function translitEnToRu(text: string): string {
  let out = '';
  const lowerAll = text.toLowerCase();
  let i = 0;
  while (i < text.length) {
    let matched = false;
    for (const [lat, cyr] of EN_TO_RU_MULTI) {
      if (lowerAll.startsWith(lat, i)) {
        const firstUpper = isUpperLetter(text[i]);
        out += firstUpper ? cyr.toUpperCase() : cyr;
        i += lat.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    const ch = text[i];
    const single = EN_TO_RU_SINGLE[ch.toLowerCase()];
    if (single !== undefined) {
      out += isUpperLetter(ch) ? single.toUpperCase() : single;
    } else {
      out += ch;
    }
    i += 1;
  }
  return out;
}

function countScripts(text: string): { cyr: number; lat: number } {
  let cyr = 0;
  let lat = 0;
  for (const ch of text) {
    if (/[а-яёА-ЯЁ]/.test(ch)) cyr += 1;
    else if (/[a-zA-Z]/.test(ch)) lat += 1;
  }
  return { cyr, lat };
}

function transliterateAuto(text: string): { text: string; direction: 'RU → EN' | 'EN → RU' } {
  const { cyr, lat } = countScripts(text);
  if (cyr >= lat && cyr > 0) {
    return { text: translitRuToEn(text), direction: 'RU → EN' };
  }
  return { text: translitEnToRu(text), direction: 'EN → RU' };
}

// --- Исправление раскладки клавиатуры (QWERTY ↔ ЙЦУКЕН) ---

const EN_LAYOUT_CHARS = "`qwertyuiop[]asdfghjkl;'zxcvbnm,.~QWERTYUIOP{}ASDFGHJKL:\"ZXCVBNM<>";
const RU_LAYOUT_CHARS = 'ёйцукенгшщзхъфывапролджэячсмитьбюЁЙЦУКЕНГШЩЗХЪФЫВАПРОЛДЖЭЯЧСМИТЬБЮ';

const EN_TO_RU_LAYOUT = new Map<string, string>();
const RU_TO_EN_LAYOUT = new Map<string, string>();

for (let i = 0; i < EN_LAYOUT_CHARS.length; i++) {
  EN_TO_RU_LAYOUT.set(EN_LAYOUT_CHARS[i], RU_LAYOUT_CHARS[i]);
  RU_TO_EN_LAYOUT.set(RU_LAYOUT_CHARS[i], EN_LAYOUT_CHARS[i]);
}

function fixKeyboardLayoutAuto(text: string): { text: string; direction: 'EN → RU' | 'RU → EN' } {
  const { cyr, lat } = countScripts(text);
  const toRussian = lat >= cyr;

  if (toRussian) {
    let out = '';
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      // Не портим десятичные числа вроде 12.34 и 1,5
      if ((ch === '.' || ch === ',') && /\d/.test(text[i - 1] ?? '') && /\d/.test(text[i + 1] ?? '')) {
        out += ch;
        continue;
      }
      out += EN_TO_RU_LAYOUT.get(ch) ?? ch;
    }
    return { text: out, direction: 'EN → RU' };
  }

  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    out += RU_TO_EN_LAYOUT.get(ch) ?? ch;
  }
  return { text: out, direction: 'RU → EN' };
}

// Применяет выбранный инструмент преобразования к тексту
export function applyTextTransform(id: TextTransformId, text: string): TransformResult {
  if (!text) {
    return {
      ok: false,
      text,
      message: tr('Сначала введите или вставьте текст', 'Enter or paste text first'),
      changed: false,
    };
  }

  switch (id) {
    case 'upper': {
      const next = text.toLocaleUpperCase('ru-RU');
      return { ok: true, text: next, message: tr('Регистр: ВЕРХНИЙ', 'Case: UPPER'), changed: next !== text };
    }
    case 'lower': {
      const next = text.toLocaleLowerCase('ru-RU');
      return { ok: true, text: next, message: tr('Регистр: нижний', 'Case: lower'), changed: next !== text };
    }
    case 'title': {
      const next = toTitleCase(text);
      return { ok: true, text: next, message: tr('Регистр: Каждое Слово', 'Case: Title Case'), changed: next !== text };
    }
    case 'sentence': {
      const next = toSentenceCase(text);
      return { ok: true, text: next, message: tr('Регистр: Как в предложении', 'Case: Sentence'), changed: next !== text };
    }
    case 'strip_breaks': {
      const next = removeLineBreaks(text);
      return { ok: true, text: next, message: tr('Переносы строк убраны', 'Line breaks removed'), changed: next !== text };
    }
    case 'strip_spaces': {
      const next = removeExtraSpaces(text);
      return { ok: true, text: next, message: tr('Лишние пробелы убраны', 'Extra spaces removed'), changed: next !== text };
    }
    case 'strip_empty_lines': {
      const next = removeEmptyLines(text);
      return { ok: true, text: next, message: tr('Пустые строки удалены', 'Empty lines removed'), changed: next !== text };
    }
    case 'sort_lines': {
      const { text: next, desc } = sortLinesSmart(text);
      return {
        ok: true,
        text: next,
        message: desc ? tr('Строки отсортированы (Я→А)', 'Sorted descending (Z→A)') : tr('Строки отсортированы (А→Я)', 'Sorted ascending (A→Z)'),
        changed: next !== text,
      };
    }
    case 'dedupe_lines': {
      const { text: next, removed } = dedupeLines(text);
      return {
        ok: true,
        text: next,
        message: removed > 0 ? `${tr('Удалено дублей', 'Duplicates removed')}: ${removed}` : tr('Дубликатов строк не найдено', 'No duplicate lines found'),
        changed: next !== text,
      };
    }
    case 'json_pretty': {
      try {
        const parsed: unknown = JSON.parse(text);
        const next = JSON.stringify(parsed, null, 2);
        return { ok: true, text: next, message: tr('JSON отформатирован', 'JSON formatted'), changed: next !== text };
      } catch (err) {
        return { ok: false, text, message: formatJsonError(err), changed: false };
      }
    }
    case 'json_minify': {
      try {
        const parsed: unknown = JSON.parse(text);
        const next = JSON.stringify(parsed);
        return { ok: true, text: next, message: tr('JSON свёрнут в строку', 'JSON minified'), changed: next !== text };
      } catch (err) {
        return { ok: false, text, message: formatJsonError(err), changed: false };
      }
    }
    case 'b64_encode': {
      try {
        const next = encodeBase64Utf8(text);
        return { ok: true, text: next, message: tr('Закодировано в Base64 (UTF-8)', 'Encoded to Base64 (UTF-8)'), changed: next !== text };
      } catch (err) {
        return {
          ok: false,
          text,
          message: `${tr('Ошибка кодирования Base64', 'Base64 encode error')}: ${String(err)}`,
          changed: false,
        };
      }
    }
    case 'b64_decode': {
      try {
        const next = decodeBase64Utf8(text);
        return { ok: true, text: next, message: tr('Декодировано из Base64 (UTF-8)', 'Decoded from Base64 (UTF-8)'), changed: next !== text };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          ok: false,
          text,
          message: `${tr('Ошибка декодирования Base64', 'Base64 decode error')}: ${msg}`,
          changed: false,
        };
      }
    }
    case 'translit': {
      const { text: next, direction } = transliterateAuto(text);
      return { ok: true, text: next, message: `${tr('Транслит', 'Transliterated')} (${direction})`, changed: next !== text };
    }
    case 'fix_layout': {
      const { text: next, direction } = fixKeyboardLayoutAuto(text);
      return {
        ok: true,
        text: next,
        message: `${tr('Раскладка исправлена', 'Layout fixed')} (${direction})`,
        changed: next !== text,
      };
    }
  }
}
