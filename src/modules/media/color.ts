// Доминирующие цвета обложки (RGB-строки формата "r, g, b")
export interface CoverPalette {
  primary: string;
  secondary: string;
}

const DEFAULT_PALETTE: CoverPalette = {
  primary: '96, 165, 250',
  secondary: '59, 130, 246',
};

const paletteCache = new Map<string, CoverPalette>();

// Извлекает два выразительных доминирующих цвета из Data URL обложки трека
export async function extractCoverPalette(
  trackKey: string,
  thumbnail: string | null,
): Promise<CoverPalette> {
  if (!thumbnail) {
    return DEFAULT_PALETTE;
  }

  const cacheKey = `${trackKey}:${thumbnail.length}`;
  const cached = paletteCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  try {
    const img = await loadImage(thumbnail);
    const canvas = document.createElement('canvas');
    const size = 24;
    canvas.width = size;
    canvas.height = size;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      return DEFAULT_PALETTE;
    }

    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);

    // Квантуем цвета по 16-шаговым корзинам, отдавая приоритет насыщенным и не слишком тёмным пикселям
    const buckets = new Map<string, { r: number; g: number; b: number; weight: number }>();

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 120) continue;

      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];

      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const lum = (r + g + b) / 3;
      const sat = max === 0 ? 0 : (max - min) / max;

      // Отсеиваем почти чёрные и почти белые пиксели фона
      if (lum < 28 || lum > 240) continue;

      const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
      const weight = 1 + sat * 4.5 + (lum > 70 && lum < 200 ? 0.8 : 0);
      const prev = buckets.get(key);
      if (prev) {
        prev.r += r * weight;
        prev.g += g * weight;
        prev.b += b * weight;
        prev.weight += weight;
      } else {
        buckets.set(key, {
          r: r * weight,
          g: g * weight,
          b: b * weight,
          weight,
        });
      }
    }

    const sorted = Array.from(buckets.values()).sort((a, b) => b.weight - a.weight);
    if (sorted.length === 0) {
      return DEFAULT_PALETTE;
    }

    const first = boostForDarkBg(sorted[0]);
    // Второй цвет выбираем достаточно контрастным относительно первого
    const secondRaw =
      sorted.find((c) => colorDistance(sorted[0], c) > 65) ?? sorted[1] ?? sorted[0];
    const second = boostForDarkBg(secondRaw);

    const palette: CoverPalette = {
      primary: `${first[0]}, ${first[1]}, ${first[2]}`,
      secondary: `${second[0]}, ${second[1]}, ${second[2]}`,
    };

    if (paletteCache.size > 40) {
      paletteCache.clear();
    }
    paletteCache.set(cacheKey, palette);
    return palette;
  } catch {
    return DEFAULT_PALETTE;
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

function colorDistance(
  a: { r: number; g: number; b: number; weight: number },
  b: { r: number; g: number; b: number; weight: number },
): number {
  const ar = a.r / a.weight;
  const ag = a.g / a.weight;
  const ab = a.b / a.weight;
  const br = b.r / b.weight;
  const bg = b.g / b.weight;
  const bb = b.b / b.weight;
  return Math.hypot(ar - br, ag - bg, ab - bb);
}

// Подтягивает яркость слишком тёмного цвета, чтобы подсветка была видна на тёмной панели
function boostForDarkBg(bucket: {
  r: number;
  g: number;
  b: number;
  weight: number;
}): [number, number, number] {
  let r = bucket.r / bucket.weight;
  let g = bucket.g / bucket.weight;
  let b = bucket.b / bucket.weight;

  const max = Math.max(r, g, b);
  if (max > 0 && max < 145) {
    const k = 145 / max;
    r = Math.min(255, r * k);
    g = Math.min(255, g * k);
    b = Math.min(255, b * k);
  }

  return [Math.round(r), Math.round(g), Math.round(b)];
}
