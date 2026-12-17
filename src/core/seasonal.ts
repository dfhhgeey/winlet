/**
 * Сезонный режим (Этап 16): зимняя гирлянда вдоль верхней кромки острова
 * и мягкий GPU-снегопад внутри контура без JS-цикла rAF (~0% CPU).
 */

export type SeasonalMode = 'auto' | 'winter' | 'off';

/** Определяет, активен ли зимний декор по выбранному режиму и текущему месяцу */
export function isWinterSeasonActive(mode: string | undefined): boolean {
  if (mode === 'off') return false;
  if (mode === 'winter') return true;
  // Режим "auto": декабрь (11), январь (0), февраль (1)
  const month = new Date().getMonth();
  return month === 11 || month === 0 || month === 1;
}

const GARLAND_COLORS = [
  '#fbbf24', // тёплый золотой
  '#f87171', // рубиновый
  '#34d399', // изумрудный
  '#60a5fa', // ледяной голубой
  '#e879f9', // сиреневый
];

/**
 * Генерирует SVG-разметку гирлянды (тонкий провод + переливающиеся лампочки),
 * адаптирующуюся под текущую ширину и скругление острова (Idle и Expanded).
 */
export function buildGarlandSvgMarkup(
  x: number,
  y: number,
  width: number,
  radius: number,
): string {
  const inset = Math.max(12, Math.min(radius * 0.72, 24));
  const startX = x + inset;
  const endX = x + width - inset;
  const span = endX - startX;
  if (span < 40) return '';

  const bulbCount = span > 420 ? 15 : span > 260 ? 10 : 7;
  const sag = span > 420 ? 5.5 : 3.6;
  const baseY = y + 1.5;

  // Волнообразный провод из плавных дуг между лампочками
  const segments: string[] = [];
  const bulbs: string[] = [];

  for (let i = 0; i < bulbCount; i++) {
    const t = i / (bulbCount - 1);
    const bx = startX + span * t;
    // Лёгкий естественный провис гирлянды к центру и между креплениями
    const arch = Math.sin(t * Math.PI) * sag * 0.65;
    const microSag = i % 2 === 1 ? 1.8 : 0;
    const by = baseY + arch + microSag;

    if (i === 0) {
      segments.push(`M ${bx.toFixed(1)} ${(baseY - 0.5).toFixed(1)}`);
    } else {
      const prevT = (i - 1) / (bulbCount - 1);
      const px = startX + span * prevT;
      const midX = (px + bx) * 0.5;
      const midY = by + 2.2;
      segments.push(`Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`);
    }

    const color = GARLAND_COLORS[i % GARLAND_COLORS.length];
    const delay = ((i * 0.37) % 2.4).toFixed(2);
    const dur = (1.9 + (i % 3) * 0.45).toFixed(2);
    const bulbY = by + 2.4;

    bulbs.push(`
      <g class="garland-bulb" style="--bulb-color:${color}; --bulb-delay:${delay}s; --bulb-dur:${dur}s;">
        <circle class="garland-halo-outer" cx="${bx.toFixed(1)}" cy="${bulbY.toFixed(1)}" r="6.2" fill="${color}" />
        <circle class="garland-halo" cx="${bx.toFixed(1)}" cy="${bulbY.toFixed(1)}" r="3.8" fill="${color}" />
        <rect x="${(bx - 1.1).toFixed(1)}" y="${(by - 0.3).toFixed(1)}" width="2.2" height="2.0" rx="0.5" fill="rgba(210,220,235,0.55)" />
        <circle class="garland-core" cx="${bx.toFixed(1)}" cy="${bulbY.toFixed(1)}" r="1.95" fill="${color}" />
      </g>
    `);
  }

  return `
    <path class="garland-wire" d="${segments.join(' ')}" />
    ${bulbs.join('')}
  `;
}

interface GarlandBulbDom {
  g: SVGGElement;
  haloOuter: SVGCircleElement;
  halo: SVGCircleElement;
  socket: SVGRectElement;
  core: SVGCircleElement;
}

interface GarlandDom {
  wire: SVGPathElement;
  bulbs: GarlandBulbDom[];
  lastGeomKey: string;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const MAX_GARLAND_BULBS = 15;
const garlandDomCache = new WeakMap<SVGGElement, GarlandDom>();

/**
 * Точечно обновляет координаты гирлянды (провода и 15 лампочек в пуле) без пересоздания SVG-узлов,
 * чтобы анимация мерцания bulbTwinkle никогда не сбрасывалась при изменении ширины пилюли.
 */
export function updateGarlandSvgInPlace(
  group: SVGGElement,
  x: number,
  y: number,
  width: number,
  radius: number,
  active: boolean,
): void {
  if (!active) {
    if (garlandDomCache.has(group) || group.hasChildNodes()) {
      group.innerHTML = '';
      garlandDomCache.delete(group);
    }
    return;
  }

  let dom = garlandDomCache.get(group);
  if (!dom || !group.hasChildNodes()) {
    group.innerHTML = '';
    const wire = document.createElementNS(SVG_NS, 'path');
    wire.setAttribute('class', 'garland-wire');
    group.appendChild(wire);

    const bulbs: GarlandBulbDom[] = [];
    for (let i = 0; i < MAX_GARLAND_BULBS; i++) {
      const color = GARLAND_COLORS[i % GARLAND_COLORS.length];
      const delay = ((i * 0.37) % 2.4).toFixed(2);
      const dur = (1.9 + (i % 3) * 0.45).toFixed(2);

      const g = document.createElementNS(SVG_NS, 'g');
      g.setAttribute('class', 'garland-bulb');
      g.setAttribute('style', `--bulb-color:${color}; --bulb-delay:${delay}s; --bulb-dur:${dur}s;`);
      g.style.visibility = 'hidden';

      const haloOuter = document.createElementNS(SVG_NS, 'circle');
      haloOuter.setAttribute('class', 'garland-halo-outer');
      haloOuter.setAttribute('r', '6.2');
      haloOuter.setAttribute('fill', color);

      const halo = document.createElementNS(SVG_NS, 'circle');
      halo.setAttribute('class', 'garland-halo');
      halo.setAttribute('r', '3.8');
      halo.setAttribute('fill', color);

      const socket = document.createElementNS(SVG_NS, 'rect');
      socket.setAttribute('width', '2.2');
      socket.setAttribute('height', '2.0');
      socket.setAttribute('rx', '0.5');
      socket.setAttribute('fill', 'rgba(210,220,235,0.55)');

      const core = document.createElementNS(SVG_NS, 'circle');
      core.setAttribute('class', 'garland-core');
      core.setAttribute('r', '1.95');
      core.setAttribute('fill', color);

      g.append(haloOuter, halo, socket, core);
      group.appendChild(g);
      bulbs.push({ g, haloOuter, halo, socket, core });
    }

    dom = { wire, bulbs, lastGeomKey: '' };
    garlandDomCache.set(group, dom);
  }

  const qx = Math.round(x / 2) * 2;
  const qy = Math.round(y / 2) * 2;
  const qw = Math.round(width / 2) * 2;
  const qr = Math.round(radius / 2) * 2;
  const geomKey = `${qx}:${qy}:${qw}:${qr}`;
  if (geomKey === dom.lastGeomKey) return;
  dom.lastGeomKey = geomKey;

  const inset = Math.max(12, Math.min(radius * 0.72, 24));
  const startX = x + inset;
  const endX = x + width - inset;
  const span = endX - startX;

  if (span < 40) {
    dom.wire.setAttribute('d', '');
    for (const b of dom.bulbs) {
      b.g.style.visibility = 'hidden';
    }
    return;
  }

  const bulbCount = span > 420 ? 15 : span > 260 ? 10 : 7;
  const sag = span > 420 ? 5.5 : 3.6;
  const baseY = y + 1.5;
  const segments: string[] = [];

  for (let i = 0; i < MAX_GARLAND_BULBS; i++) {
    const b = dom.bulbs[i];
    if (i >= bulbCount) {
      b.g.style.visibility = 'hidden';
      continue;
    }

    const t = i / (bulbCount - 1);
    const bx = startX + span * t;
    const arch = Math.sin(t * Math.PI) * sag * 0.65;
    const microSag = i % 2 === 1 ? 1.8 : 0;
    const by = baseY + arch + microSag;

    if (i === 0) {
      segments.push(`M ${bx.toFixed(1)} ${(baseY - 0.5).toFixed(1)}`);
    } else {
      const prevT = (i - 1) / (bulbCount - 1);
      const px = startX + span * prevT;
      const midX = (px + bx) * 0.5;
      const midY = by + 2.2;
      segments.push(`Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`);
    }

    const bxStr = bx.toFixed(1);
    const bulbYStr = (by + 2.4).toFixed(1);
    b.g.style.visibility = 'visible';
    b.haloOuter.setAttribute('cx', bxStr);
    b.haloOuter.setAttribute('cy', bulbYStr);
    b.halo.setAttribute('cx', bxStr);
    b.halo.setAttribute('cy', bulbYStr);
    b.socket.setAttribute('x', (bx - 1.1).toFixed(1));
    b.socket.setAttribute('y', (by - 0.3).toFixed(1));
    b.core.setAttribute('cx', bxStr);
    b.core.setAttribute('cy', bulbYStr);
  }

  dom.wire.setAttribute('d', segments.join(' '));
}

interface FlakeSpec {
  left: number;
  size: number;
  dur: number;
  delay: number;
  drift: number;
  opacity: number;
}

const SNOW_FLAKES: FlakeSpec[] = [
  { left: 6, size: 2.5, dur: 6.8, delay: -1.2, drift: 10, opacity: 0.45 },
  { left: 14, size: 3.2, dur: 8.4, delay: -4.1, drift: -12, opacity: 0.38 },
  { left: 22, size: 2.0, dur: 5.9, delay: -2.6, drift: 8, opacity: 0.52 },
  { left: 31, size: 3.5, dur: 9.2, delay: -6.3, drift: -14, opacity: 0.34 },
  { left: 39, size: 2.4, dur: 7.1, delay: -0.5, drift: 11, opacity: 0.46 },
  { left: 48, size: 2.8, dur: 8.0, delay: -3.8, drift: -9, opacity: 0.4 },
  { left: 56, size: 2.2, dur: 6.4, delay: -5.1, drift: 12, opacity: 0.5 },
  { left: 64, size: 3.4, dur: 9.6, delay: -2.0, drift: -13, opacity: 0.32 },
  { left: 73, size: 2.5, dur: 7.4, delay: -4.7, drift: 9, opacity: 0.44 },
  { left: 81, size: 3.0, dur: 8.6, delay: -1.5, drift: -11, opacity: 0.38 },
  { left: 89, size: 2.2, dur: 6.2, delay: -3.2, drift: 8, opacity: 0.48 },
  { left: 95, size: 2.7, dur: 7.8, delay: -5.8, drift: -10, opacity: 0.4 },
];

/** Возвращает лёгкую CSS-разметку снежинок (анимация полностью на GPU transform) */
export function buildSnowLayerMarkup(): string {
  return SNOW_FLAKES.map(
    (f) =>
      `<span class="snow-flake" style="left:${f.left}%;width:${f.size}px;height:${f.size}px;--snow-dur:${f.dur}s;--snow-delay:${f.delay}s;--snow-drift:${f.drift}px;--snow-op:${f.opacity};"></span>`,
  ).join('');
}
