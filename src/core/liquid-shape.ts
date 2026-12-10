/**
 * Строит замкнутый SVG-путь скруглённого прямоугольника с «жидким» волнистым
 * нижним краем при раскрытии или схлопывании панели.
 *
 * @param x левый край (CSS px)
 * @param y верхний край (CSS px)
 * @param width ширина острова
 * @param height высота острова
 * @param radius радиус скругления углов
 * @param waveAmp амплитуда жидкого прогиба нижней кромки (положительная — прогиб вниз)
 */
export function buildLiquidIslandPath(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  waveAmp: number,
): string {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  const right = x + width;
  const bottom = y + height;

  // При околонулевой амплитуде рисуем чистый скруглённый прямоугольник
  if (Math.abs(waveAmp) < 0.15) {
    return [
      `M ${f(x + r)} ${f(y)}`,
      `L ${f(right - r)} ${f(y)}`,
      `Q ${f(right)} ${f(y)} ${f(right)} ${f(y + r)}`,
      `L ${f(right)} ${f(bottom - r)}`,
      `Q ${f(right)} ${f(bottom)} ${f(right - r)} ${f(bottom)}`,
      `L ${f(x + r)} ${f(bottom)}`,
      `Q ${f(x)} ${f(bottom)} ${f(x)} ${f(bottom - r)}`,
      `L ${f(x)} ${f(y + r)}`,
      `Q ${f(x)} ${f(y)} ${f(x + r)} ${f(y)}`,
      'Z',
    ].join(' ');
  }

  // На нижней кромке формируем симметричную «каплеобразную» волну на двух кубических Безье
  const midX = x + width * 0.5;
  const span = Math.max(10, width - 2 * r);
  const edgeDip = waveAmp * 0.25;
  const centerBulge = waveAmp;

  return [
    `M ${f(x + r)} ${f(y)}`,
    `L ${f(right - r)} ${f(y)}`,
    `Q ${f(right)} ${f(y)} ${f(right)} ${f(y + r)}`,
    `L ${f(right)} ${f(bottom - r)}`,
    `Q ${f(right)} ${f(bottom)} ${f(right - r)} ${f(bottom)}`,
    // Правая половина волны к центру
    `C ${f(right - r - span * 0.16)} ${f(bottom - edgeDip)}, ${f(midX + span * 0.18)} ${f(bottom + centerBulge)}, ${f(midX)} ${f(bottom + centerBulge)}`,
    // Левая половина волны от центра к левому скруглению
    `C ${f(midX - span * 0.18)} ${f(bottom + centerBulge)}, ${f(x + r + span * 0.16)} ${f(bottom - edgeDip)}, ${f(x + r)} ${f(bottom)}`,
    `Q ${f(x)} ${f(bottom)} ${f(x)} ${f(bottom - r)}`,
    `L ${f(x)} ${f(y + r)}`,
    `Q ${f(x)} ${f(y)} ${f(x + r)} ${f(y)}`,
    'Z',
  ].join(' ');
}

function f(n: number): string {
  return n.toFixed(2);
}
