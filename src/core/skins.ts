import { tr } from './i18n';

/**
 * Скины «жильцов» пилюли (Этапы 20–21): 13 полностью оригинальных векторных персонажей + классика.
 * Житель располагается строго слева с краю пилюли (Idle), его глаза плавно следят за курсором
 * по всему экрану через CSS-переменные --gaze-x / --gaze-y, а цвет можно настраивать пресетами и RGB.
 */

export type PillSkinId =
  | 'none'
  | 'cat'
  | 'eyes'
  | 'spark'
  | 'pixel'
  | 'snowman'
  | 'stickman'
  | 'pendulum'
  | 'lava'
  | 'pulse'
  | 'ghost'
  | 'bot'
  | 'fox'
  | 'axolotl';

export type PillSkinMood = 'idle' | 'music' | 'alert';

export interface PillSkinDef {
  id: PillSkinId;
  name: string;
  subtitle: string;
  accent: string;
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

/** Готовые пресеты цветов для окрашивания жильца пилюли */
export function getSkinColorPresets(): Array<{ label: string; hex: string }> {
  return [
    { label: tr('Белый', 'White'), hex: '#f8fafc' },
    { label: tr('Золотой', 'Gold'), hex: '#fbbf24' },
    { label: tr('Оранжевый', 'Orange'), hex: '#fb923c' },
    { label: tr('Коралл', 'Coral'), hex: '#fb7185' },
    { label: tr('Розовый', 'Pink'), hex: '#f472b6' },
    { label: tr('Сиреневый', 'Violet'), hex: '#a78bfa' },
    { label: tr('Голубой', 'Sky Blue'), hex: '#60a5fa' },
    { label: tr('Бирюзовый', 'Cyan'), hex: '#22d3ee' },
    { label: tr('Изумрудный', 'Emerald'), hex: '#34d399' },
    { label: tr('Лаймовый', 'Lime'), hex: '#a3e635' },
  ];
}

export const SKIN_COLOR_PRESETS = getSkinColorPresets();

export function getPillSkins(): PillSkinDef[] {
  return [
    {
      id: 'none',
      name: tr('Классика', 'Classic'),
      subtitle: tr('Чистая пилюля без жильца', 'Clean pill with no dweller'),
      accent: '#94a3b8',
    },
    {
      id: 'eyes',
      name: tr('Глазки', 'Eyes'),
      subtitle: tr('Живой взгляд прямо в пилюле', 'Lively eyes watching inside the pill'),
      accent: '#f8fafc',
    },
    {
      id: 'spark',
      name: tr('Искорка', 'Spark'),
      subtitle: tr('Сфера, меняет цвет от настроения', 'Mood-reactive glowing orb'),
      accent: '#fb923c',
    },
    {
      id: 'pixel',
      name: tr('Пиксель', 'Pixel'),
      subtitle: tr('8-битный герой, следит за курсором', '8-bit buddy tracking your cursor'),
      accent: '#f97316',
    },
    {
      id: 'cat',
      name: tr('Ночной котик', 'Night Kitty'),
      subtitle: tr('Ушки, усы и золотые глаза', 'Ears, whiskers, and golden eyes'),
      accent: '#fbbf24',
    },
    {
      id: 'snowman',
      name: tr('Снеговичок', 'Snowman'),
      subtitle: tr('Ведёрко, шарфик и морковка', 'Bucket hat, scarf, and carrot nose'),
      accent: '#38bdf8',
    },
    {
      id: 'stickman',
      name: tr('Человечек', 'Stickman'),
      subtitle: tr('Контурный герой, танцует под трек', 'Minimal buddy dancing to your music'),
      accent: '#fca5a5',
    },
    {
      id: 'pendulum',
      name: tr('Маятник', 'Pendulum'),
      subtitle: tr('Кинетические шарики с глазками', 'Kinetic cradle spheres with eyes'),
      accent: '#a78bfa',
    },
    {
      id: 'lava',
      name: tr('Лава-лампа', 'Lava Lamp'),
      subtitle: tr('Плавные капли по настроению', 'Floating mood-reactive blobs'),
      accent: '#f43f5e',
    },
    {
      id: 'pulse',
      name: tr('Кардио', 'Cardio'),
      subtitle: tr('Живой пульс ЭКГ и сердечко', 'Live ECG waveform and heart'),
      accent: '#34d399',
    },
    {
      id: 'ghost',
      name: tr('Огонёк Люмен', 'Lumen Wisp'),
      subtitle: tr('Светящийся дух пилюли', 'Glowing little pill spirit'),
      accent: '#38bdf8',
    },
    {
      id: 'bot',
      name: tr('Робот Байт', 'Byte Bot'),
      subtitle: tr('Антеннка и OLED-визор', 'Antenna and OLED visor'),
      accent: '#34d399',
    },
    {
      id: 'fox',
      name: tr('Кибер-лисёнок', 'Cyber Fox'),
      subtitle: tr('Рыжие ушки и изумрудный взгляд', 'Amber ears and emerald gaze'),
      accent: '#fb923c',
    },
    {
      id: 'axolotl',
      name: tr('Аксолотль Луна', 'Luna Axolotl'),
      subtitle: tr('Пушистые веточки и улыбка', 'Fluffy gills and sweet smile'),
      accent: '#f472b6',
    },
  ];
}

export const PILL_SKINS = getPillSkins();

export function normalizePillSkin(raw: string | undefined): PillSkinId {
  switch (raw) {
    case 'none':
    case 'cat':
    case 'eyes':
    case 'spark':
    case 'pixel':
    case 'snowman':
    case 'stickman':
    case 'pendulum':
    case 'lava':
    case 'pulse':
    case 'ghost':
    case 'bot':
    case 'fox':
    case 'axolotl':
      return raw;
    default:
      return 'cat';
  }
}

/** Нормализует цвет #RRGGBB; возвращает пустую строку для режима «Авто» */
export function normalizeSkinColor(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(trimmed)) {
    return trimmed;
  }
  return '';
}

/** Конвертирует #RRGGBB в объект { r, g, b } */
export function hexToRgb(hex: string): RgbColor | null {
  const clean = normalizeSkinColor(hex);
  if (!clean) return null;
  return {
    r: parseInt(clean.slice(1, 3), 16),
    g: parseInt(clean.slice(3, 5), 16),
    b: parseInt(clean.slice(5, 7), 16),
  };
}

/** Конвертирует R, G, B (0..255) в #rrggbb */
export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
  const toHex = (v: number): string => clamp(v).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Парсит цвет из строки пользователя:
 * поддерживает `rgb(255, 128, 64)`, `255, 128, 64`, `255 128 64`, а также `#ff8040` / `#f84`.
 */
export function parseColorInputToHex(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;

  if (/^#[0-9a-f]{6}$/.test(trimmed)) {
    return trimmed;
  }
  const shortHex = trimmed.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/);
  if (shortHex) {
    return `#${shortHex[1]}${shortHex[1]}${shortHex[2]}${shortHex[2]}${shortHex[3]}${shortHex[3]}`;
  }

  const rgbMatch = trimmed.match(
    /^(?:rgb\s*\(\s*)?(\d{1,3})\s*[,;\s]\s*(\d{1,3})\s*[,;\s]\s*(\d{1,3})\s*\)?$/,
  );
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    if (r <= 255 && g <= 255 && b <= 255) {
      return rgbToHex(r, g, b);
    }
  }
  return null;
}

/** Выбирает контрастный цвет глаз (#0f172a или #f8fafc) для заданного фона */
function contrastInk(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return '#0f172a';
  const lum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return lum > 0.42 ? '#0f172a' : '#f8fafc';
}

/** Смешивает цвет с белым для получения мягкого вторичного оттенка */
function tintColor(hex: string, amount = 0.32): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  return rgbToHex(
    rgb.r + (255 - rgb.r) * amount,
    rgb.g + (255 - rgb.g) * amount,
    rgb.b + (255 - rgb.b) * amount,
  );
}

function moodColorVars(
  idleHex: string,
  musicHex: string,
  alertHex: string,
  custom: string,
  suffix = '',
): string {
  const s = suffix;
  if (custom) {
    return `--skin-col${s}-idle:${custom};--skin-col${s}-music:${custom};--skin-col${s}-alert:${custom};`;
  }
  return `--skin-col${s}-idle:${idleHex};--skin-col${s}-music:${musicHex};--skin-col${s}-alert:${alertHex};`;
}

interface SkinTopDom {
  identity: string;
  leftG: SVGGElement | null;
  rightG: SVGGElement | null;
  midG: SVGGElement | null;
  lastGeom: string;
  lastVisible: boolean | null;
}

const skinTopDomCache = new WeakMap<SVGGElement, SkinTopDom>();

function buildSkinTopPairMarkup(skin: PillSkinId, custom: string): string {
  switch (skin) {
    case 'cat': {
      const innerEar = custom || '#f472b6';
      return `
        <g class="skin-top-ears is-cat">
          <g class="skin-top-left">
            <path d="M -8 2 L -4 -9 L 6 1 Z" fill="#11131b" stroke="rgba(255,255,255,0.22)" stroke-width="1" stroke-linejoin="round" />
            <path d="M -5 0.5 L -3.2 -5.5 L 2.5 0.5 Z" fill="${innerEar}" opacity="0.78" />
          </g>
          <g class="skin-top-right">
            <path d="M -6 1 L 4 -9 L 8 2 Z" fill="#11131b" stroke="rgba(255,255,255,0.22)" stroke-width="1" stroke-linejoin="round" />
            <path d="M -2.5 0.5 L 3.2 -5.5 L 5 0.5 Z" fill="${innerEar}" opacity="0.78" />
          </g>
        </g>
      `;
    }
    case 'fox': {
      const fur = custom || '#ea580c';
      return `
        <g class="skin-top-ears is-fox">
          <g class="skin-top-left">
            <path d="M -9 2 L -5 -10 L 7 1 Z" fill="${fur}" stroke="rgba(255,237,213,0.35)" stroke-width="0.9" stroke-linejoin="round" />
            <path d="M -6.2 -5.2 L -5 -10 L -1.4 -5.8 Z" fill="#fff7ed" />
          </g>
          <g class="skin-top-right">
            <path d="M -7 1 L 5 -10 L 9 2 Z" fill="${fur}" stroke="rgba(255,237,213,0.35)" stroke-width="0.9" stroke-linejoin="round" />
            <path d="M 1.4 -5.8 L 5 -10 L 6.2 -5.2 Z" fill="#fff7ed" />
          </g>
        </g>
      `;
    }
    case 'bot': {
      const led = custom || '#34d399';
      const ledLight = custom ? tintColor(custom, 0.38) : '#6ee7b7';
      return `
        <g class="skin-top-ears is-bot">
          <g class="skin-top-mid">
            <line x1="0" y1="1" x2="0" y2="-6.5" stroke="rgba(148,163,184,0.75)" stroke-width="1.6" stroke-linecap="round" />
            <circle class="skin-antenna-halo" cx="0" cy="-7.8" r="4.2" fill="${led}" />
            <circle class="skin-antenna-led" cx="0" cy="-7.8" r="2.1" fill="${ledLight}" />
          </g>
        </g>
      `;
    }
    case 'ghost': {
      const halo = custom || '#38bdf8';
      const sparkDot = custom ? tintColor(custom, 0.45) : '#bae6fd';
      return `
        <g class="skin-top-ears is-ghost">
          <g class="skin-top-mid">
            <ellipse class="skin-ghost-halo" cx="0" cy="-5.5" rx="15" ry="2.6" fill="none" stroke="${halo}" stroke-width="1.5" />
            <circle cx="-18" cy="-4.5" r="1.3" fill="${sparkDot}" opacity="0.75" />
            <circle cx="18" cy="-4.5" r="1.3" fill="${sparkDot}" opacity="0.75" />
          </g>
        </g>
      `;
    }
    case 'axolotl': {
      const gill = custom || '#f472b6';
      const gillLight = custom ? tintColor(custom, 0.35) : '#f9a8d4';
      return `
        <g class="skin-top-ears is-axolotl">
          <g class="skin-top-left">
            <path d="M -4 1 Q -12 -5 -14 -8" fill="none" stroke="${gill}" stroke-width="2.1" stroke-linecap="round" />
            <path d="M -2 1 Q -7 -7 -7 -10" fill="none" stroke="${gillLight}" stroke-width="1.9" stroke-linecap="round" />
            <path d="M 1 1 Q -1 -6 1 -8.5" fill="none" stroke="${gill}" stroke-width="1.8" stroke-linecap="round" />
          </g>
          <g class="skin-top-right">
            <path d="M 4 1 Q 12 -5 14 -8" fill="none" stroke="${gill}" stroke-width="2.1" stroke-linecap="round" />
            <path d="M 2 1 Q 7 -7 7 -10" fill="none" stroke="${gillLight}" stroke-width="1.9" stroke-linecap="round" />
            <path d="M -1 1 Q 1 -6 -1 -8.5" fill="none" stroke="${gill}" stroke-width="1.8" stroke-linecap="round" />
          </g>
        </g>
      `;
    }
    default:
      return '';
  }
}

/**
 * Точечно обновляет верхний SVG-силуэт жильца на дуге пилюли без пересоздания узлов и сброса анимаций.
 * Разметка пересобирается только при реальной смене `skin` или `customColor`.
 */
export function updateSkinTopSvgInPlace(
  group: SVGGElement,
  skin: PillSkinId,
  x: number,
  y: number,
  width: number,
  radius: number,
  visible: boolean,
  customColor = '',
): void {
  const custom = normalizeSkinColor(customColor);
  const identity = `${skin}:${custom}`;
  let state = skinTopDomCache.get(group);

  if (!state || state.identity !== identity) {
    const markup = buildSkinTopPairMarkup(skin, custom);
    group.innerHTML = markup;
    state = {
      identity,
      leftG: group.querySelector<SVGGElement>('.skin-top-left'),
      rightG: group.querySelector<SVGGElement>('.skin-top-right'),
      midG: group.querySelector<SVGGElement>('.skin-top-mid'),
      lastGeom: '',
      lastVisible: null,
    };
    skinTopDomCache.set(group, state);
  }

  const hasContent = Boolean(state.leftG || state.rightG || state.midG);
  const show = visible && width >= 120 && hasContent;
  if (state.lastVisible !== show) {
    state.lastVisible = show;
    group.style.visibility = show ? 'visible' : 'hidden';
  }
  if (!show) return;

  const qx = Math.round(x / 2) * 2;
  const qy = Math.round(y / 2) * 2;
  const qw = Math.round(width / 2) * 2;
  const qr = Math.round(radius / 2) * 2;
  const geom = `${qx}:${qy}:${qw}:${qr}`;
  if (geom === state.lastGeom) return;
  state.lastGeom = geom;

  const leftAnchor = x + Math.max(22, radius + 8);
  const rightAnchor = x + width - Math.max(22, radius + 8);
  const midX = x + width * 0.5;
  const topY = y + 1;

  if (state.leftG) {
    state.leftG.setAttribute('transform', `translate(${leftAnchor.toFixed(1)}, ${topY.toFixed(1)})`);
  }
  if (state.rightG) {
    state.rightG.setAttribute('transform', `translate(${rightAnchor.toFixed(1)}, ${topY.toFixed(1)})`);
  }
  if (state.midG) {
    state.midG.setAttribute('transform', `translate(${midX.toFixed(1)}, ${topY.toFixed(1)})`);
  }
}

/**
 * Верхний SVG-силуэт жильца на верхней дуге пилюли (только для ушастых/антенных персонажей в Idle).
 * Использует чистую геометрию без CSS blur — ~0% CPU.
 */
export function buildSkinTopSvgMarkup(
  skin: PillSkinId,
  x: number,
  y: number,
  width: number,
  radius: number,
  visible: boolean,
  customColor = '',
): string {
  if (!visible || width < 120) {
    return '';
  }

  const custom = normalizeSkinColor(customColor);
  const leftAnchor = x + Math.max(22, radius + 8);
  const rightAnchor = x + width - Math.max(22, radius + 8);
  const midX = x + width * 0.5;
  const topY = y + 1;

  switch (skin) {
    case 'cat': {
      const innerEar = custom || '#f472b6';
      return `
        <g class="skin-top-ears is-cat">
          <path d="M ${(leftAnchor - 8).toFixed(1)} ${(topY + 2).toFixed(1)} L ${(leftAnchor - 4).toFixed(1)} ${(topY - 9).toFixed(1)} L ${(leftAnchor + 6).toFixed(1)} ${(topY + 1).toFixed(1)} Z" fill="#11131b" stroke="rgba(255,255,255,0.22)" stroke-width="1" stroke-linejoin="round" />
          <path d="M ${(leftAnchor - 5).toFixed(1)} ${(topY + 0.5).toFixed(1)} L ${(leftAnchor - 3.2).toFixed(1)} ${(topY - 5.5).toFixed(1)} L ${(leftAnchor + 2.5).toFixed(1)} ${(topY + 0.5).toFixed(1)} Z" fill="${innerEar}" opacity="0.78" />
          <path d="M ${(rightAnchor - 6).toFixed(1)} ${(topY + 1).toFixed(1)} L ${(rightAnchor + 4).toFixed(1)} ${(topY - 9).toFixed(1)} L ${(rightAnchor + 8).toFixed(1)} ${(topY + 2).toFixed(1)} Z" fill="#11131b" stroke="rgba(255,255,255,0.22)" stroke-width="1" stroke-linejoin="round" />
          <path d="M ${(rightAnchor - 2.5).toFixed(1)} ${(topY + 0.5).toFixed(1)} L ${(rightAnchor + 3.2).toFixed(1)} ${(topY - 5.5).toFixed(1)} L ${(rightAnchor + 5).toFixed(1)} ${(topY + 0.5).toFixed(1)} Z" fill="${innerEar}" opacity="0.78" />
        </g>
      `;
    }

    case 'fox': {
      const fur = custom || '#ea580c';
      return `
        <g class="skin-top-ears is-fox">
          <path d="M ${(leftAnchor - 9).toFixed(1)} ${(topY + 2).toFixed(1)} L ${(leftAnchor - 5).toFixed(1)} ${(topY - 10).toFixed(1)} L ${(leftAnchor + 7).toFixed(1)} ${(topY + 1).toFixed(1)} Z" fill="${fur}" stroke="rgba(255,237,213,0.35)" stroke-width="0.9" stroke-linejoin="round" />
          <path d="M ${(leftAnchor - 6.2).toFixed(1)} ${(topY - 5.2).toFixed(1)} L ${(leftAnchor - 5).toFixed(1)} ${(topY - 10).toFixed(1)} L ${(leftAnchor - 1.4).toFixed(1)} ${(topY - 5.8).toFixed(1)} Z" fill="#fff7ed" />
          <path d="M ${(rightAnchor - 7).toFixed(1)} ${(topY + 1).toFixed(1)} L ${(rightAnchor + 5).toFixed(1)} ${(topY - 10).toFixed(1)} L ${(rightAnchor + 9).toFixed(1)} ${(topY + 2).toFixed(1)} Z" fill="${fur}" stroke="rgba(255,237,213,0.35)" stroke-width="0.9" stroke-linejoin="round" />
          <path d="M ${(rightAnchor + 1.4).toFixed(1)} ${(topY - 5.8).toFixed(1)} L ${(rightAnchor + 5).toFixed(1)} ${(topY - 10).toFixed(1)} L ${(rightAnchor + 6.2).toFixed(1)} ${(topY - 5.2).toFixed(1)} Z" fill="#fff7ed" />
        </g>
      `;
    }

    case 'bot': {
      const led = custom || '#34d399';
      const ledLight = custom ? tintColor(custom, 0.38) : '#6ee7b7';
      return `
        <g class="skin-top-ears is-bot">
          <line x1="${midX.toFixed(1)}" y1="${(topY + 1).toFixed(1)}" x2="${midX.toFixed(1)}" y2="${(topY - 6.5).toFixed(1)}" stroke="rgba(148,163,184,0.75)" stroke-width="1.6" stroke-linecap="round" />
          <circle class="skin-antenna-halo" cx="${midX.toFixed(1)}" cy="${(topY - 7.8).toFixed(1)}" r="4.2" fill="${led}" />
          <circle class="skin-antenna-led" cx="${midX.toFixed(1)}" cy="${(topY - 7.8).toFixed(1)}" r="2.1" fill="${ledLight}" />
        </g>
      `;
    }

    case 'ghost': {
      const halo = custom || '#38bdf8';
      const sparkDot = custom ? tintColor(custom, 0.45) : '#bae6fd';
      return `
        <g class="skin-top-ears is-ghost">
          <ellipse class="skin-ghost-halo" cx="${midX.toFixed(1)}" cy="${(topY - 5.5).toFixed(1)}" rx="15" ry="2.6" fill="none" stroke="${halo}" stroke-width="1.5" />
          <circle cx="${(midX - 18).toFixed(1)}" cy="${(topY - 4.5).toFixed(1)}" r="1.3" fill="${sparkDot}" opacity="0.75" />
          <circle cx="${(midX + 18).toFixed(1)}" cy="${(topY - 4.5).toFixed(1)}" r="1.3" fill="${sparkDot}" opacity="0.75" />
        </g>
      `;
    }

    case 'axolotl': {
      const gill = custom || '#f472b6';
      const gillLight = custom ? tintColor(custom, 0.35) : '#f9a8d4';
      return `
        <g class="skin-top-ears is-axolotl">
          <path d="M ${(leftAnchor - 4).toFixed(1)} ${(topY + 1).toFixed(1)} Q ${(leftAnchor - 12).toFixed(1)} ${(topY - 5).toFixed(1)} ${(leftAnchor - 14).toFixed(1)} ${(topY - 8).toFixed(1)}" fill="none" stroke="${gill}" stroke-width="2.1" stroke-linecap="round" />
          <path d="M ${(leftAnchor - 2).toFixed(1)} ${(topY + 1).toFixed(1)} Q ${(leftAnchor - 7).toFixed(1)} ${(topY - 7).toFixed(1)} ${(leftAnchor - 7).toFixed(1)} ${(topY - 10).toFixed(1)}" fill="none" stroke="${gillLight}" stroke-width="1.9" stroke-linecap="round" />
          <path d="M ${(leftAnchor + 1).toFixed(1)} ${(topY + 1).toFixed(1)} Q ${(leftAnchor - 1).toFixed(1)} ${(topY - 6).toFixed(1)} ${(leftAnchor + 1).toFixed(1)} ${(topY - 8.5).toFixed(1)}" fill="none" stroke="${gill}" stroke-width="1.8" stroke-linecap="round" />
          <path d="M ${(rightAnchor + 4).toFixed(1)} ${(topY + 1).toFixed(1)} Q ${(rightAnchor + 12).toFixed(1)} ${(topY - 5).toFixed(1)} ${(rightAnchor + 14).toFixed(1)} ${(topY - 8).toFixed(1)}" fill="none" stroke="${gill}" stroke-width="2.1" stroke-linecap="round" />
          <path d="M ${(rightAnchor + 2).toFixed(1)} ${(topY + 1).toFixed(1)} Q ${(rightAnchor + 7).toFixed(1)} ${(topY - 7).toFixed(1)} ${(rightAnchor + 7).toFixed(1)} ${(topY - 10).toFixed(1)}" fill="none" stroke="${gillLight}" stroke-width="1.9" stroke-linecap="round" />
          <path d="M ${(rightAnchor - 1).toFixed(1)} ${(topY + 1).toFixed(1)} Q ${(rightAnchor + 1).toFixed(1)} ${(topY - 6).toFixed(1)} ${(rightAnchor - 1).toFixed(1)} ${(topY - 8.5).toFixed(1)}" fill="none" stroke="${gill}" stroke-width="1.8" stroke-linecap="round" />
        </g>
      `;
    }

    default:
      return '';
  }
}

/** Рисует круглые глаза персонажа с живым слежением за курсором (--gaze-x / --gaze-y)
 * и обоими состояниями (normal + music), переключаемыми через CSS без пересоздания SVG */
function renderTrackedEyes(
  color: string,
  y = 11.5,
  lx = 7.6,
  rx = 14.4,
  ampX = 1.6,
  ampY = 1.2,
): string {
  return `
    <g class="skin-eye-track" style="--gaze-amp-x:${ampX.toFixed(1)}px;--gaze-amp-y:${ampY.toFixed(1)}px;">
      <g class="skin-mood-normal">
        <g class="skin-eyes is-blink">
          <circle cx="${lx.toFixed(1)}" cy="${y.toFixed(1)}" r="1.85" fill="${color}" />
          <circle cx="${rx.toFixed(1)}" cy="${y.toFixed(1)}" r="1.85" fill="${color}" />
          <circle cx="${(lx + 0.55).toFixed(1)}" cy="${(y - 0.55).toFixed(1)}" r="0.55" fill="#ffffff" opacity="0.92" />
          <circle cx="${(rx + 0.55).toFixed(1)}" cy="${(y - 0.55).toFixed(1)}" r="0.55" fill="#ffffff" opacity="0.92" />
        </g>
      </g>
      <g class="skin-mood-music">
        <g class="skin-eyes is-music">
          <path d="M ${(lx - 2).toFixed(1)} ${(y + 0.8).toFixed(1)} Q ${lx.toFixed(1)} ${(y - 2.1).toFixed(1)} ${(lx + 2).toFixed(1)} ${(y + 0.8).toFixed(1)}" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round" />
          <path d="M ${(rx - 2).toFixed(1)} ${(y + 0.8).toFixed(1)} Q ${rx.toFixed(1)} ${(y - 2.1).toFixed(1)} ${(rx + 2).toFixed(1)} ${(y + 0.8).toFixed(1)}" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round" />
        </g>
      </g>
    </g>
  `;
}

/**
 * Компактная живая иконка жильца (24×24 viewBox) для левого края Idle-пилюли и превью в Настройках.
 */
export function renderSkinAvatarSvg(
  skin: PillSkinId,
  mood: PillSkinMood = 'idle',
  size = 24,
  customColor = '',
): string {
  const custom = normalizeSkinColor(customColor);

  if (skin === 'none') {
    return `
      <svg class="skin-avatar-svg is-none is-mood-${mood}" data-mood="${mood}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
        <rect x="3" y="7.5" width="18" height="9" rx="4.5" fill="#181b26" stroke="rgba(255,255,255,0.28)" stroke-width="1.2" />
        <circle cx="8.5" cy="12" r="1.2" fill="#94a3b8" />
        <circle cx="15.5" cy="12" r="1.2" fill="#94a3b8" />
      </svg>
    `;
  }

  switch (skin) {
    // 1. Живые овальные «Глазки» прямо внутри пилюли — без корпуса, следят за курсором
    case 'eyes': {
      const vars = moodColorVars('#f8fafc', '#fb923c', '#fbbf24', custom);
      const fallback = custom || (mood === 'music' ? '#fb923c' : mood === 'alert' ? '#fbbf24' : '#f8fafc');
      const eyeColor = `var(--skin-col, ${fallback})`;
      return `
        <svg class="skin-avatar-svg is-eyes is-mood-${mood}" data-mood="${mood}" style="${vars}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
          <g class="skin-eye-track" style="--gaze-amp-x:2.6px;--gaze-amp-y:2.0px;">
            <g class="skin-mood-normal">
              <g class="skin-eyes is-blink">
                <rect x="5.2" y="6.8" width="4.4" height="9.4" rx="2.2" fill="${eyeColor}" />
                <rect x="14.4" y="6.8" width="4.4" height="9.4" rx="2.2" fill="${eyeColor}" />
              </g>
            </g>
            <g class="skin-mood-music">
              <path d="M4.2 12.2 Q7.4 8.2 10.6 12.2" fill="none" stroke="${eyeColor}" stroke-width="2.1" stroke-linecap="round" />
              <path d="M13.4 12.2 Q16.6 8.2 19.8 12.2" fill="none" stroke="${eyeColor}" stroke-width="2.1" stroke-linecap="round" />
              <path d="M9.6 15.6 Q12 17.5 14.4 15.6" fill="none" stroke="${eyeColor}" stroke-width="1.5" stroke-linecap="round" />
            </g>
          </g>
        </svg>
      `;
    }

    // 2. Светящаяся круглая мордочка «Искорка»
    case 'spark': {
      const vars = moodColorVars('#f1f5f9', '#fb923c', '#f59e0b', custom);
      const fallback = custom || (mood === 'music' ? '#fb923c' : mood === 'alert' ? '#f59e0b' : '#f1f5f9');
      const bodyColor = `var(--skin-col, ${fallback})`;
      const eyeInk = custom ? contrastInk(custom) : '#0f172a';
      return `
        <svg class="skin-avatar-svg is-spark is-mood-${mood}" data-mood="${mood}" style="${vars}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
          <circle cx="12" cy="12" r="8.6" fill="${bodyColor}" />
          <ellipse cx="9.2" cy="7.2" rx="2.8" ry="1.3" fill="#ffffff" opacity="0.32" transform="rotate(-20 9.2 7.2)" />
          <g class="skin-eye-track" style="--gaze-amp-x:2.2px;--gaze-amp-y:1.6px;">
            <g class="skin-mood-normal">
              <g class="skin-eyes is-blink">
                <rect x="7.8" y="8.8" width="2.7" height="5.4" rx="1.35" fill="${eyeInk}" />
                <rect x="13.5" y="8.8" width="2.7" height="5.4" rx="1.35" fill="${eyeInk}" />
              </g>
            </g>
            <g class="skin-mood-music">
              <path d="M7.0 12.0 Q8.8 9.6 10.6 12.0" fill="none" stroke="${eyeInk}" stroke-width="1.8" stroke-linecap="round" />
              <path d="M13.4 12.0 Q15.2 9.6 17.0 12.0" fill="none" stroke="${eyeInk}" stroke-width="1.8" stroke-linecap="round" />
            </g>
          </g>
        </svg>
      `;
    }

    // 3. 8-битный ретро-герой «Пиксель»
    case 'pixel': {
      const vars = moodColorVars('#fb8563', '#4ade80', '#fbbf24', custom);
      const fallback = custom || (mood === 'music' ? '#4ade80' : mood === 'alert' ? '#fbbf24' : '#fb8563');
      const body = `var(--skin-col, ${fallback})`;
      const eyeInk = custom ? contrastInk(custom) : '#0f172a';
      return `
        <svg class="skin-avatar-svg is-pixel is-mood-${mood}" data-mood="${mood}" style="${vars}" viewBox="0 0 24 24" width="${size}" height="${size}" shape-rendering="crispEdges" aria-hidden="true">
          <path d="M7 4 H17 V6 H19 V8 H21 V18 H18 V16 H15 V18 H13 V16 H11 V18 H9 V16 H6 V18 H3 V8 H5 V6 H7 Z" fill="${body}" />
          <g class="skin-eye-track" style="--gaze-amp-x:1.8px;--gaze-amp-y:1.4px;">
            <g class="skin-eyes is-blink">
              <g class="skin-mood-normal">
                <rect x="7" y="9" width="3" height="3" fill="${eyeInk}" /><rect x="14" y="9" width="3" height="3" fill="${eyeInk}" />
              </g>
              <g class="skin-mood-music">
                <rect x="6" y="10" width="2" height="2" fill="${eyeInk}" /><rect x="8" y="8" width="2" height="2" fill="${eyeInk}" /><rect x="14" y="8" width="2" height="2" fill="${eyeInk}" /><rect x="16" y="10" width="2" height="2" fill="${eyeInk}" />
              </g>
            </g>
          </g>
        </svg>
      `;
    }

    // 4. Зимний «Снеговичок» в ведёрке, шарфике и с морковкой
    case 'snowman': {
      const vars = moodColorVars('#38bdf8', '#ef4444', '#f59e0b', custom);
      const fallback = custom || (mood === 'music' ? '#ef4444' : mood === 'alert' ? '#f59e0b' : '#38bdf8');
      const scarf = `var(--skin-col, ${fallback})`;
      return `
        <svg class="skin-avatar-svg is-snowman is-mood-${mood}" data-mood="${mood}" style="${vars}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
          <circle cx="12" cy="18.2" r="5.1" fill="#e2e8f0" />
          <circle cx="12" cy="11.2" r="4.3" fill="#f8fafc" />
          <path d="M8.6 7.6 L9.6 3.4 L14.4 3.4 L15.4 7.6 Z" fill="#94a3b8" stroke="#cbd5e1" stroke-width="0.6" />
          <rect x="7.8" y="7.0" width="8.4" height="1.3" rx="0.6" fill="${custom ? scarf : '#64748b'}" />
          <rect x="8.2" y="14.2" width="7.6" height="1.9" rx="0.9" fill="${scarf}" />
          <rect x="13.4" y="15.2" width="2.0" height="3.2" rx="0.8" fill="${scarf}" />
          <g class="skin-eye-track" style="--gaze-amp-x:1.5px;--gaze-amp-y:1.0px;">
            <g class="skin-eyes is-blink">
              <g class="skin-mood-normal">
                <circle cx="10.3" cy="10.4" r="0.95" fill="#0f172a" /><circle cx="13.7" cy="10.4" r="0.95" fill="#0f172a" />
              </g>
              <g class="skin-mood-music">
                <path d="M9.4 10.6 Q10.2 9.6 11.0 10.6 M13.0 10.6 Q13.8 9.6 14.6 10.6" fill="none" stroke="#0f172a" stroke-width="1.2" stroke-linecap="round" />
              </g>
            </g>
            <polygon points="12,11.2 15.1,11.9 12,12.5" fill="#fb923c" />
          </g>
        </svg>
      `;
    }

    // 5. Контурный «Человечек»
    case 'stickman': {
      const vars = moodColorVars('#f1f5f9', '#fb923c', '#fbbf24', custom);
      const fallback = custom || (mood === 'music' ? '#fb923c' : mood === 'alert' ? '#fbbf24' : '#f1f5f9');
      const stroke = `var(--skin-col, ${fallback})`;
      return `
        <svg class="skin-avatar-svg is-stickman is-mood-${mood}" data-mood="${mood}" style="${vars}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
          <circle cx="12" cy="7.2" r="4.0" fill="none" stroke="${stroke}" stroke-width="1.8" />
          <g class="skin-eye-track" style="--gaze-amp-x:1.3px;--gaze-amp-y:1.0px;">
            <g class="skin-eyes is-blink">
              <circle cx="10.7" cy="7.0" r="0.8" fill="${stroke}" />
              <circle cx="13.3" cy="7.0" r="0.8" fill="${stroke}" />
            </g>
          </g>
          <line x1="12" y1="11.2" x2="12" y2="17.8" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round" />
          <g class="skin-stick-arms">
            <path class="skin-mood-normal" d="M8.0 15.2 L12 13.0 L16.0 15.2" fill="none" stroke="${stroke}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
            <path class="skin-mood-music" d="M7.2 10.6 L12 13.4 L16.8 10.6" fill="none" stroke="${stroke}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
          </g>
          <path d="M9.4 21.4 L12 17.6 L14.6 21.4" fill="none" stroke="${stroke}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      `;
    }

    // 6. Кинетический «Маятник»
    case 'pendulum': {
      const vars = moodColorVars('#cbd5e1', '#fb923c', '#fbbf24', custom);
      const fallback = custom || (mood === 'music' ? '#fb923c' : mood === 'alert' ? '#fbbf24' : '#cbd5e1');
      const ballColor = `var(--skin-col, ${fallback})`;
      const eyeInk = custom ? contrastInk(custom) : '#0f172a';
      return `
        <svg class="skin-avatar-svg is-pendulum is-mood-${mood}" data-mood="${mood}" style="${vars}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
          <line x1="4" y1="4" x2="20" y2="4" stroke="rgba(255,255,255,0.45)" stroke-width="1.5" stroke-linecap="round" />
          <g class="skin-pend-left">
            <line x1="7.2" y1="4.5" x2="7.2" y2="15.5" stroke="rgba(255,255,255,0.42)" stroke-width="1" />
            <circle cx="7.2" cy="17.2" r="2.6" fill="${ballColor}" />
          </g>
          <line x1="12" y1="4.5" x2="12" y2="15.5" stroke="rgba(255,255,255,0.42)" stroke-width="1" />
          <circle cx="12" cy="17.2" r="2.7" fill="${ballColor}" />
          <g class="skin-eye-track" style="--gaze-amp-x:1.0px;--gaze-amp-y:0.8px;">
            <circle cx="11.1" cy="17.0" r="0.65" fill="${eyeInk}" />
            <circle cx="12.9" cy="17.0" r="0.65" fill="${eyeInk}" />
          </g>
          <g class="skin-pend-right">
            <line x1="16.8" y1="4.5" x2="16.8" y2="15.5" stroke="rgba(255,255,255,0.42)" stroke-width="1" />
            <circle cx="16.8" cy="17.2" r="2.6" fill="${ballColor}" />
          </g>
        </svg>
      `;
    }

    // 7. «Лава-лампа»
    case 'lava': {
      const vars1 = moodColorVars('#f43f5e', '#f97316', '#fbbf24', custom);
      const custom2 = custom ? tintColor(custom, 0.35) : '';
      const vars2 = moodColorVars('#fb923c', '#fb7185', '#fde047', custom2, '2');
      const fallback1 = custom || (mood === 'music' ? '#f97316' : mood === 'alert' ? '#fbbf24' : '#f43f5e');
      const fallback2 = custom2 || (mood === 'music' ? '#fb7185' : mood === 'alert' ? '#fde047' : '#fb923c');
      const blob = `var(--skin-col, ${fallback1})`;
      const blob2 = `var(--skin-col2, ${fallback2})`;
      return `
        <svg class="skin-avatar-svg is-lava is-mood-${mood}" data-mood="${mood}" style="${vars1}${vars2}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
          <path d="M9.2 4.5 L14.8 4.5 L16.8 18.2 L7.2 18.2 Z" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.34)" stroke-width="1" stroke-linejoin="round" />
          <circle class="skin-lava-b1" cx="11.4" cy="14.2" r="2.4" fill="${blob}" />
          <circle class="skin-lava-b2" cx="12.8" cy="9.6" r="1.7" fill="${blob2}" />
          <rect x="8.6" y="3.0" width="6.8" height="1.8" rx="0.7" fill="#64748b" />
          <path d="M7.2 18.2 L16.8 18.2 L17.6 21.0 L6.4 21.0 Z" fill="#475569" />
        </svg>
      `;
    }

    // 8. «Кардио»
    case 'pulse': {
      const vars = moodColorVars('#34d399', '#fb7185', '#fbbf24', custom);
      const fallback = custom || (mood === 'music' ? '#fb7185' : mood === 'alert' ? '#fbbf24' : '#34d399');
      const col = `var(--skin-col, ${fallback})`;
      return `
        <svg class="skin-avatar-svg is-pulse is-mood-${mood}" data-mood="${mood}" style="${vars}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">
          <path class="skin-ecg-line" d="M2 13 H6.5 L8.5 8.5 L10.6 17.2 L12.8 10.6 L14.5 13 H16.5" fill="none" stroke="${col}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
          <path class="skin-heart" d="M19.4 10.6 C19.4 9.5 18.2 9.0 17.5 9.8 C16.8 9.0 15.6 9.5 15.6 10.6 C15.6 12.1 17.5 13.6 17.5 13.6 C17.5 13.6 19.4 12.1 19.4 10.6 Z" fill="${col}" />
        </svg>
      `;
    }

    // 9. «Ночной котик»
    case 'cat': {
      const eyeCol = custom || '#fbbf24';
      const innerEar = custom ? tintColor(custom, 0.22) : '#f472b6';
      return `
        <svg class="skin-avatar-svg is-cat is-mood-${mood}" data-mood="${mood}" viewBox="0 0 22 22" width="${size}" height="${size}" aria-hidden="true">
          <path d="M4.2 9.5 L5.5 3.6 L9.4 7.2 Z" fill="#1c2030" stroke="rgba(255,255,255,0.24)" stroke-width="0.7" />
          <path d="M17.8 9.5 L16.5 3.6 L12.6 7.2 Z" fill="#1c2030" stroke="rgba(255,255,255,0.24)" stroke-width="0.7" />
          <path d="M5.4 8.2 L6.1 5.0 L8.2 7.2 Z" fill="${innerEar}" opacity="0.82" />
          <path d="M16.6 8.2 L15.9 5.0 L13.8 7.2 Z" fill="${innerEar}" opacity="0.82" />
          <ellipse cx="11" cy="12.6" rx="7.6" ry="6.5" fill="#1c2030" stroke="rgba(255,255,255,0.22)" stroke-width="0.9" />
          ${renderTrackedEyes(eyeCol, 12.0, 8.0, 14.0, 1.8, 1.3)}
          <path d="M10.2 14.4 L11 15.1 L11.8 14.4" fill="none" stroke="${innerEar}" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M2.8 13.4 L5.4 13.7 M2.8 15.1 L5.4 14.8 M19.2 13.4 L16.6 13.7 M19.2 15.1 L16.6 14.8" stroke="rgba(255,255,255,0.34)" stroke-width="0.8" stroke-linecap="round" />
        </svg>
      `;
    }

    // 10. «Огонёк Люмен»
    case 'ghost': {
      const bodyFill = custom ? tintColor(custom, 0.32) : 'rgba(186,230,253,0.92)';
      const strokeCol = custom || '#38bdf8';
      const eyeInk = custom ? contrastInk(bodyFill) : '#0f172a';
      return `
        <svg class="skin-avatar-svg is-ghost is-mood-${mood}" data-mood="${mood}" viewBox="0 0 22 22" width="${size}" height="${size}" aria-hidden="true">
          <path d="M5 11.5 C5 6.4 7.5 3.5 11 3.5 C14.5 3.5 17 6.4 17 11.5 L17 17.8 L14.8 16.2 L12.9 18 L11 16.2 L9.1 18 L7.2 16.2 L5 17.8 Z" fill="${bodyFill}" stroke="${strokeCol}" stroke-width="0.9" stroke-linejoin="round" />
          ${renderTrackedEyes(eyeInk, 10.6, 8.6, 13.4, 1.7, 1.3)}
          <ellipse cx="6.9" cy="12.6" rx="1.2" ry="0.7" fill="${strokeCol}" opacity="0.5" />
          <ellipse cx="15.1" cy="12.6" rx="1.2" ry="0.7" fill="${strokeCol}" opacity="0.5" />
        </svg>
      `;
    }

    // 11. «Робот Байт»
    case 'bot': {
      const led = custom || '#34d399';
      const ledSoft = custom ? tintColor(custom, 0.35) : 'rgba(110,231,183,0.6)';
      return `
        <svg class="skin-avatar-svg is-bot is-mood-${mood}" data-mood="${mood}" viewBox="0 0 22 22" width="${size}" height="${size}" aria-hidden="true">
          <line x1="11" y1="5.5" x2="11" y2="2.6" stroke="#94a3b8" stroke-width="1.3" stroke-linecap="round" />
          <circle cx="11" cy="2.2" r="1.4" fill="${led}" />
          <rect x="3.4" y="5.6" width="15.2" height="12.6" rx="4.2" fill="#1e293b" stroke="rgba(148,163,184,0.45)" stroke-width="1" />
          <rect x="5.4" y="8.0" width="11.2" height="6.8" rx="2.4" fill="#090d16" />
          <g class="skin-eye-track" style="--gaze-amp-x:1.7px;--gaze-amp-y:1.1px;">
            <g class="skin-mood-normal">
              <g class="skin-eyes is-blink"><rect x="7.3" y="9.9" width="2.4" height="3.1" rx="1" fill="${led}" /><rect x="12.3" y="9.9" width="2.4" height="3.1" rx="1" fill="${led}" /></g>
            </g>
            <g class="skin-mood-music">
              <path d="M7.2 11.8 Q8.6 9.6 10 11.8 M12 11.8 Q13.4 9.6 14.8 11.8" fill="none" stroke="${led}" stroke-width="1.6" stroke-linecap="round" />
            </g>
          </g>
          <rect x="8.8" y="15.9" width="4.4" height="1.1" rx="0.55" fill="${ledSoft}" />
        </svg>
      `;
    }

    // 12. «Кибер-лисёнок»
    case 'fox': {
      const earCol = custom || '#ea580c';
      const furCol = custom ? tintColor(custom, 0.14) : '#f97316';
      const eyeCol = custom ? contrastInk(furCol) : '#10b981';
      return `
        <svg class="skin-avatar-svg is-fox is-mood-${mood}" data-mood="${mood}" viewBox="0 0 22 22" width="${size}" height="${size}" aria-hidden="true">
          <path d="M4.0 10.2 L4.8 3.2 L9.5 7.4 Z" fill="${earCol}" stroke="rgba(255,237,213,0.35)" stroke-width="0.7" />
          <path d="M18.0 10.2 L17.2 3.2 L12.5 7.4 Z" fill="${earCol}" stroke="rgba(255,237,213,0.35)" stroke-width="0.7" />
          <path d="M4.8 3.2 L5.9 6.2 L7.4 5.5 Z" fill="#fff7ed" />
          <path d="M17.2 3.2 L16.1 6.2 L14.6 5.5 Z" fill="#fff7ed" />
          <path d="M3.8 12.2 C3.8 8.3 7.0 6.4 11 6.4 C15.0 6.4 18.2 8.3 18.2 12.2 C18.2 15.8 14.5 18.6 11 18.6 C7.5 18.6 3.8 15.8 3.8 12.2 Z" fill="${furCol}" />
          <path d="M5.4 14.2 Q11 11.4 16.6 14.2 Q14.2 18.4 11 18.6 Q7.8 18.4 5.4 14.2 Z" fill="#fff7ed" />
          ${renderTrackedEyes(eyeCol, 11.4, 8.1, 13.9, 1.7, 1.2)}
          <circle cx="11" cy="14.9" r="1.25" fill="#1f2937" />
        </svg>
      `;
    }

    // 13. «Аксолотль Луна»
    case 'axolotl': {
      const gillCol = custom || '#ec4899';
      const faceCol = custom ? tintColor(custom, 0.58) : '#fbcfe8';
      const borderCol = custom || '#f472b6';
      return `
        <svg class="skin-avatar-svg is-axolotl is-mood-${mood}" data-mood="${mood}" viewBox="0 0 22 22" width="${size}" height="${size}" aria-hidden="true">
          <path d="M5.2 9.4 L2.2 7.2 M4.8 11.8 L1.8 11.4 M5.4 14.2 L2.6 15.4" stroke="${gillCol}" stroke-width="1.6" stroke-linecap="round" />
          <path d="M16.8 9.4 L19.8 7.2 M17.2 11.8 L20.2 11.4 M16.6 14.2 L19.4 15.4" stroke="${gillCol}" stroke-width="1.6" stroke-linecap="round" />
          <ellipse cx="11" cy="11.8" rx="6.6" ry="6.0" fill="${faceCol}" stroke="${borderCol}" stroke-width="0.9" />
          ${renderTrackedEyes('#1f2937', 11.0, 8.4, 13.6, 1.6, 1.2)}
          <ellipse cx="6.8" cy="13.0" rx="1.2" ry="0.7" fill="${borderCol}" opacity="0.65" />
          <ellipse cx="15.2" cy="13.0" rx="1.2" ry="0.7" fill="${borderCol}" opacity="0.65" />
          <path d="M9.3 13.8 Q11 15.3 12.7 13.8" fill="none" stroke="${gillCol}" stroke-width="1.15" stroke-linecap="round" />
        </svg>
      `;
    }
  }
}
