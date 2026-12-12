import { tr } from '../../core/i18n';

export interface MathResult {
  expression: string;
  value: number;
  formatted: string;
}

export interface UnitResult {
  fromLabel: string;
  toLabel: string;
  formatted: string;
  rawNumber: string;
}

export interface CurrencyQuery {
  amount: number;
  from: string;
  to: string;
}

export interface TimerQuery {
  durationSec: number;
  label: string;
  isReminder: boolean;
  summary: string;
}

export interface BrightnessQuery {
  mode: 'show' | 'set' | 'delta';
  value?: number;
}

export function formatSmartNumber(n: number): string {
  if (!Number.isFinite(n)) return '';
  if (Math.abs(n) < 1e-12) return '0';
  const rounded = Number(n.toFixed(6));
  if (Number.isInteger(rounded) && Math.abs(rounded) < 1e15) {
    return String(rounded);
  }
  return String(rounded);
}

export function formatTimerHuman(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

// --- 1. Безопасный калькулятор (рекурсивный спуск без eval) ---

const MATH_FUNCS: Record<string, (x: number) => number> = {
  sqrt: Math.sqrt,
  abs: Math.abs,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  log: Math.log10,
  ln: Math.log,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
};

export function tryEvaluateMath(raw: string): MathResult | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Специальный синтаксис процентов: «15% от 2400» / «15% of 2400»
  const pctOf = trimmed.match(/^(-?\d+(?:[.,]\d+)?)\s*%\s*(?:от|of)\s*(-?\d+(?:[.,]\d+)?)$/i);
  if (pctOf) {
    const p = Number(pctOf[1].replace(',', '.'));
    const base = Number(pctOf[2].replace(',', '.'));
    if (Number.isFinite(p) && Number.isFinite(base)) {
      const val = (base * p) / 100;
      return { expression: trimmed, value: val, formatted: formatSmartNumber(val) };
    }
  }

  // «500 + 15%» или «500 - 15%»
  const pctAdd = trimmed.match(/^(-?\d+(?:[.,]\d+)?)\s*([+-])\s*(\d+(?:[.,]\d+)?)\s*%$/);
  if (pctAdd) {
    const base = Number(pctAdd[1].replace(',', '.'));
    const op = pctAdd[2];
    const p = Number(pctAdd[3].replace(',', '.'));
    if (Number.isFinite(base) && Number.isFinite(p)) {
      const delta = (base * p) / 100;
      const val = op === '+' ? base + delta : base - delta;
      return { expression: trimmed, value: val, formatted: formatSmartNumber(val) };
    }
  }

  // Выражение должно содержать хотя бы один оператор, скобку или функцию (простое число не считаем формулой)
  if (!/[+\-*/×÷^%()]/.test(trimmed) && !/\b(?:sqrt|abs|sin|cos|tan|log|ln|round|floor|ceil|pi)\b/i.test(trimmed)) {
    return null;
  }

  const expr = trimmed
    .replace(/,/g, '.')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/\*\*/g, '^')
    .replace(/^=\s*/, '');

  // Разрешаем только математические символы и латинские имена функций/констант
  if (!/^[0-9a-zA-Z.+\-*/^%()\s]+$/.test(expr)) {
    return null;
  }

  let pos = 0;
  const skipWs = (): void => {
    while (pos < expr.length && /\s/.test(expr[pos])) pos += 1;
  };

  const parseExpr = (): number => {
    let left = parseTerm();
    while (true) {
      skipWs();
      const ch = expr[pos];
      if (ch === '+' || ch === '-') {
        pos += 1;
        const right = parseTerm();
        left = ch === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (true) {
      skipWs();
      const ch = expr[pos];
      if (ch === '*' || ch === '/' || ch === '%') {
        pos += 1;
        const right = parsePower();
        if (ch === '*') left *= right;
        else if (ch === '/') {
          if (right === 0) throw new Error('div0');
          left /= right;
        } else {
          left %= right;
        }
      } else {
        break;
      }
    }
    return left;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    skipWs();
    if (expr[pos] === '^') {
      pos += 1;
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  };

  const parseUnary = (): number => {
    skipWs();
    if (expr[pos] === '+') {
      pos += 1;
      return parseUnary();
    }
    if (expr[pos] === '-') {
      pos += 1;
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    skipWs();
    if (expr[pos] === '(') {
      pos += 1;
      const val = parseExpr();
      skipWs();
      if (expr[pos] !== ')') throw new Error('paren');
      pos += 1;
      return val;
    }

    const numMatch = expr.slice(pos).match(/^(?:\d+(?:\.\d*)?|\.\d+)/);
    if (numMatch) {
      pos += numMatch[0].length;
      return Number(numMatch[0]);
    }

    const idMatch = expr.slice(pos).match(/^[a-zA-Z]+/);
    if (idMatch) {
      const id = idMatch[0].toLowerCase();
      pos += idMatch[0].length;
      if (id === 'pi') return Math.PI;
      if (id === 'e') return Math.E;
      const fn = MATH_FUNCS[id];
      if (!fn) throw new Error('ident');
      skipWs();
      if (expr[pos] !== '(') throw new Error('fn-paren');
      pos += 1;
      const arg = parseExpr();
      skipWs();
      if (expr[pos] !== ')') throw new Error('fn-close');
      pos += 1;
      return fn(arg);
    }

    throw new Error('token');
  };

  try {
    const value = parseExpr();
    skipWs();
    if (pos !== expr.length || !Number.isFinite(value)) {
      return null;
    }
    return {
      expression: trimmed,
      value,
      formatted: formatSmartNumber(value),
    };
  } catch {
    return null;
  }
}

// --- 2. Конвертация физических единиц (оффлайн, RU + EN) ---

interface UnitDef {
  category: 'length' | 'mass' | 'data' | 'speed' | 'time' | 'temp';
  label: string;
  labelEn?: string;
  toBase: number;
}

const UNIT_ALIASES: Array<[string[], UnitDef]> = [
  // Длина (база: метр)
  [['mm', 'мм', 'миллиметр', 'миллиметров'], { category: 'length', label: 'мм', labelEn: 'mm', toBase: 0.001 }],
  [['cm', 'см', 'сантиметр', 'сантиметров'], { category: 'length', label: 'см', labelEn: 'cm', toBase: 0.01 }],
  [['m', 'м', 'метр', 'метра', 'метров'], { category: 'length', label: 'м', labelEn: 'm', toBase: 1 }],
  [['km', 'км', 'километр', 'километра', 'километров'], { category: 'length', label: 'км', labelEn: 'km', toBase: 1000 }],
  [['in', 'inch', 'inches', 'дюйм', 'дюйма', 'дюймов'], { category: 'length', label: 'in', toBase: 0.0254 }],
  [['ft', 'foot', 'feet', 'фут', 'фута', 'футов'], { category: 'length', label: 'ft', toBase: 0.3048 }],
  [['yd', 'yard', 'yards', 'ярд', 'ярда', 'ярдов'], { category: 'length', label: 'yd', toBase: 0.9144 }],
  [['mi', 'mile', 'miles', 'миля', 'мили', 'миль'], { category: 'length', label: 'mi', toBase: 1609.344 }],

  // Масса (база: грамм)
  [['mg', 'мг'], { category: 'mass', label: 'мг', labelEn: 'mg', toBase: 0.001 }],
  [['g', 'г', 'гр', 'грамм', 'граммов'], { category: 'mass', label: 'г', labelEn: 'g', toBase: 1 }],
  [['kg', 'кг', 'килограмм', 'килограммов'], { category: 'mass', label: 'кг', labelEn: 'kg', toBase: 1000 }],
  [['t', 'т', 'тонна', 'тонн'], { category: 'mass', label: 'т', labelEn: 't', toBase: 1_000_000 }],
  [['oz', 'унция', 'унций'], { category: 'mass', label: 'oz', toBase: 28.349523 }],
  [['lb', 'lbs', 'фунт', 'фунта', 'фунтов'], { category: 'mass', label: 'lb', toBase: 453.59237 }],

  // Данные (база: байт, двоичные 1024)
  [['b', 'byte', 'bytes', 'байт'], { category: 'data', label: 'B', toBase: 1 }],
  [['kb', 'кб', 'килобайт'], { category: 'data', label: 'KB', toBase: 1024 }],
  [['mb', 'мб', 'мегабайт'], { category: 'data', label: 'MB', toBase: 1024 ** 2 }],
  [['gb', 'гб', 'гигабайт'], { category: 'data', label: 'GB', toBase: 1024 ** 3 }],
  [['tb', 'тб', 'терабайт'], { category: 'data', label: 'TB', toBase: 1024 ** 4 }],

  // Скорость (база: м/с)
  [['m/s', 'ms', 'м/с'], { category: 'speed', label: 'м/с', labelEn: 'm/s', toBase: 1 }],
  [['km/h', 'kmh', 'kph', 'км/ч', 'кмч'], { category: 'speed', label: 'км/ч', labelEn: 'km/h', toBase: 1 / 3.6 }],
  [['mph', 'миль/ч'], { category: 'speed', label: 'mph', toBase: 0.44704 }],
  [['kn', 'knot', 'knots', 'узел', 'узлов'], { category: 'speed', label: 'узл', labelEn: 'kn', toBase: 0.514444 }],

  // Время (база: секунда)
  [['s', 'sec', 'с', 'сек', 'секунд'], { category: 'time', label: 'с', labelEn: 's', toBase: 1 }],
  [['min', 'мин', 'минут'], { category: 'time', label: 'мин', labelEn: 'min', toBase: 60 }],
  [['h', 'hr', 'hour', 'hours', 'ч', 'час', 'часов'], { category: 'time', label: 'ч', labelEn: 'h', toBase: 3600 }],
  [['d', 'day', 'days', 'д', 'дн', 'день', 'дней'], { category: 'time', label: 'дн', labelEn: 'd', toBase: 86400 }],

  // Температура
  [['c', '°c', 'celsius', 'цельсий', 'цельсия'], { category: 'temp', label: '°C', toBase: 0 }],
  [['f', '°f', 'fahrenheit', 'фаренгейт', 'фаренгейта'], { category: 'temp', label: '°F', toBase: 1 }],
  [['k', 'kelvin', 'кельвин', 'кельвина'], { category: 'temp', label: 'K', toBase: 2 }],
];

function unitLabel(def: UnitDef): string {
  return def.labelEn ? tr(def.label, def.labelEn) : def.label;
}

const UNIT_MAP = new Map<string, UnitDef>();
for (const [aliases, def] of UNIT_ALIASES) {
  for (const a of aliases) {
    UNIT_MAP.set(a, def);
  }
}

export function tryConvertUnit(raw: string): UnitResult | null {
  const m = raw
    .trim()
    .match(/^(-?\d+(?:[.,]\d+)?)\s*([a-zA-Zа-яА-ЯёЁ°/]+)\s+(?:в|to|in|->|=)\s+([a-zA-Zа-яА-ЯёЁ°/]+)$/i);
  if (!m) return null;

  const amount = Number(m[1].replace(',', '.'));
  const fromDef = UNIT_MAP.get(m[2].toLowerCase());
  const toDef = UNIT_MAP.get(m[3].toLowerCase());
  if (!Number.isFinite(amount) || !fromDef || !toDef || fromDef.category !== toDef.category) {
    return null;
  }

  let result: number;
  if (fromDef.category === 'temp') {
    let celsius = amount;
    if (fromDef.toBase === 1) celsius = ((amount - 32) * 5) / 9;
    else if (fromDef.toBase === 2) celsius = amount - 273.15;

    if (toDef.toBase === 0) result = celsius;
    else if (toDef.toBase === 1) result = (celsius * 9) / 5 + 32;
    else result = celsius + 273.15;
  } else {
    result = (amount * fromDef.toBase) / toDef.toBase;
  }

  const rawNumber = formatSmartNumber(Number(result.toFixed(4)));
  const fromUnit = unitLabel(fromDef);
  const toUnit = unitLabel(toDef);
  return {
    fromLabel: `${formatSmartNumber(amount)} ${fromUnit}`,
    toLabel: toUnit,
    formatted: `${rawNumber} ${toUnit}`,
    rawNumber,
  };
}

// --- 3. Разбор валют (RU + EN) ---

const CURRENCY_ALIASES: Record<string, string> = {
  $: 'USD',
  usd: 'USD',
  доллар: 'USD',
  доллара: 'USD',
  долларов: 'USD',
  бакс: 'USD',
  баксов: 'USD',
  '€': 'EUR',
  eur: 'EUR',
  евро: 'EUR',
  '₽': 'RUB',
  rub: 'RUB',
  руб: 'RUB',
  рубль: 'RUB',
  рубля: 'RUB',
  рублей: 'RUB',
  '£': 'GBP',
  gbp: 'GBP',
  фунт: 'GBP',
  фунтов: 'GBP',
  '¥': 'CNY',
  cny: 'CNY',
  юань: 'CNY',
  юаней: 'CNY',
  jpy: 'JPY',
  иен: 'JPY',
  йен: 'JPY',
  kzt: 'KZT',
  тенге: 'KZT',
  byn: 'BYN',
  uah: 'UAH',
  грн: 'UAH',
  гривен: 'UAH',
  try: 'TRY',
  лир: 'TRY',
  лира: 'TRY',
  aed: 'AED',
  дирхам: 'AED',
  chf: 'CHF',
  франк: 'CHF',
  pln: 'PLN',
  злотых: 'PLN',
  cad: 'CAD',
  aud: 'AUD',
};

export function parseCurrencyQuery(raw: string): CurrencyQuery | null {
  const trimmed = raw.trim();

  // «100 usd в rub», «100$ in rub», «5000 руб to eur»
  const pair = trimmed.match(
    /^(\d+(?:[.,]\d+)?)\s*([$€₽£¥]|[a-zA-Zа-яА-ЯёЁ]+)\s+(?:в|to|in|->|=)\s+([$€₽£¥]|[a-zA-Zа-яА-ЯёЁ]+)$/i,
  );
  if (pair) {
    const amount = Number(pair[1].replace(',', '.'));
    const from = CURRENCY_ALIASES[pair[2].toLowerCase()];
    const to = CURRENCY_ALIASES[pair[3].toLowerCase()];
    if (Number.isFinite(amount) && from && to && from !== to) {
      return { amount, from, to };
    }
  }

  // Короткая форма: «100$» или «250 eur» → по умолчанию в RUB (а если из RUB, то в USD)
  const single = trimmed.match(/^(\d+(?:[.,]\d+)?)\s*([$€₽£¥]|[a-zA-Zа-яА-ЯёЁ]+)$/i);
  if (single) {
    const amount = Number(single[1].replace(',', '.'));
    const from = CURRENCY_ALIASES[single[2].toLowerCase()];
    if (Number.isFinite(amount) && from) {
      return { amount, from, to: from === 'RUB' ? 'USD' : 'RUB' };
    }
  }

  return null;
}

// --- 4. Разбор фраз таймера и напоминаний ---

function parseDurationTokens(text: string): { seconds: number; rest: string } {
  const regex = /(\d+)\s*(ч(?:ас(?:а|ов)?)?|h(?:r|ours?)?|м(?:ин(?:ут(?:у|ы)?)?)?|m(?:in(?:utes?)?)?|с(?:ек(?:унд(?:у|ы)?)?)?|s(?:ec(?:onds?)?)?)(?=\s|$|[,.;!?])/gi;
  let totalSec = 0;
  let lastEnd = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const val = Number(match[1]);
    const unit = match[2].toLowerCase();
    if (unit.startsWith('ч') || unit.startsWith('h')) {
      totalSec += val * 3600;
    } else if (unit.startsWith('м') || unit.startsWith('m')) {
      totalSec += val * 60;
    } else {
      totalSec += val;
    }
    lastEnd = match.index + match[0].length;
  }

  // Если ввели просто «таймер 5» без единицы — считаем минутами
  if (totalSec === 0) {
    const bare = text.trim().match(/^(\d+)(?:\s+(.*))?$/);
    if (bare) {
      return { seconds: Number(bare[1]) * 60, rest: (bare[2] ?? '').trim() };
    }
  }

  return { seconds: totalSec, rest: text.slice(lastEnd).trim() };
}

export function parseTimerQuery(raw: string): TimerQuery | null {
  const trimmed = raw.trim();

  // «напомни в 21:30 текст»
  const atTime = trimmed.match(
    /^(?:напомни(?:ть)?|remind(?:\s+me)?)\s+(?:в|at)\s+(\d{1,2})[:.](\d{2})(?:\s+(.+))?$/i,
  );
  if (atTime) {
    const hh = Number(atTime[1]);
    const mm = Number(atTime[2]);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      const now = new Date();
      const target = new Date(now);
      target.setHours(hh, mm, 0, 0);
      if (target.getTime() <= now.getTime()) {
        target.setDate(target.getDate() + 1);
      }
      const durationSec = Math.max(1, Math.round((target.getTime() - now.getTime()) / 1000));
      const hhmm = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      const label =
        (atTime[3] ?? '').trim() || tr(`Напоминание на ${hhmm}`, `Reminder at ${hhmm}`);
      return {
        durationSec,
        label,
        isReminder: true,
        summary: tr(
          `В ${hhmm} (через ${formatTimerHuman(durationSec)})`,
          `At ${hhmm} (in ${formatTimerHuman(durationSec)})`,
        ),
      };
    }
  }

  // «напомни через 10 мин позвонить» / «remind in 5m stretch»
  const remindIn = trimmed.match(
    /^(?:напомни(?:ть)?|remind(?:\s+me)?)\s+(?:через|in)\s+(.+)$/i,
  );
  if (remindIn) {
    const { seconds, rest } = parseDurationTokens(remindIn[1]);
    if (seconds > 0) {
      return {
        durationSec: seconds,
        label: rest || tr('Напоминание', 'Reminder'),
        isReminder: true,
        summary: tr(`Через ${formatTimerHuman(seconds)}`, `In ${formatTimerHuman(seconds)}`),
      };
    }
  }

  // «таймер 5 мин [название]» / «timer 10m [label]»
  const timerCmd = trimmed.match(/^(?:таймер|timer)\s+(.+)$/i);
  if (timerCmd) {
    const { seconds, rest } = parseDurationTokens(timerCmd[1]);
    if (seconds > 0) {
      const h = formatTimerHuman(seconds);
      return {
        durationSec: seconds,
        label: rest || tr(`Таймер ${h}`, `Timer ${h}`),
        isReminder: false,
        summary: tr(`Отсчёт ${h}`, `Countdown ${h}`),
      };
    }
  }

  return null;
}

// --- 5. Разбор команды яркости ---

export function parseBrightnessQuery(raw: string): BrightnessQuery | null {
  const trimmed = raw.trim();
  const m = trimmed.match(/^(?:яркость|ярк|brightness|bright)(?:\s+([+-]?\d+)\s*%?)?$/i);
  if (!m) return null;

  if (!m[1]) {
    return { mode: 'show' };
  }
  const arg = m[1];
  const val = Number(arg);
  if (!Number.isFinite(val)) return null;
  if (arg.startsWith('+') || arg.startsWith('-')) {
    return { mode: 'delta', value: val };
  }
  return { mode: 'set', value: Math.max(0, Math.min(100, val)) };
}
