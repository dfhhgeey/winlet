import './overlay.css';
import { setLang, tr } from '../../core/i18n';
import {
  closeScreenshotOverlay,
  completeColorPicker,
  completeScreenshotRegion,
  getConfig,
  getOverlayMetadata,
  getOverlayScreenshot,
  runOcrSelection,
  runQrSelection,
  startScreenRecording,
} from '../../core/ipc';
import type { RegionCompleteAction, ScreenshotTool } from '../../core/types';
import { icons } from '../../ui/icons';

type DrawTool = 'select' | 'pencil' | 'arrow' | 'rect' | 'highlighter' | 'blur' | 'text';
type HandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

type AnnotationOp =
  | {
      kind: 'stroke';
      tool: 'pencil' | 'highlighter';
      color: string;
      width: number;
      points: Array<{ x: number; y: number }>;
    }
  | {
      kind: 'arrow' | 'rect';
      color: string;
      width: number;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    }
  | {
      kind: 'blur';
      x: number;
      y: number;
      w: number;
      h: number;
    }
  | {
      kind: 'text';
      color: string;
      size: number;
      x: number;
      y: number;
      text: string;
    };

const PALETTE = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ffffff', '#111827'];
const SIZES = [3, 6, 10];
const HANDLE_SIZE = 8;

// Загружает оверлей выбора области, редактора, OCR, QR или пипетки
export async function bootstrapOverlay(rawTool: string | null): Promise<void> {
  const tool: ScreenshotTool =
    rawTool === 'ocr' || rawTool === 'qr' || rawTool === 'picker' || rawTool === 'record'
      ? rawTool
      : 'region';

  const app = document.getElementById('app');
  if (!app) return;

  let meta;
  let pngBuffer: ArrayBuffer;
  try {
    const [ovMeta, ovPng, cfg] = await Promise.all([
      getOverlayMetadata(),
      getOverlayScreenshot(),
      getConfig().catch(() => null),
    ]);
    meta = ovMeta;
    pngBuffer = ovPng;
    if (cfg?.language) setLang(cfg.language);
  } catch (err) {
    console.error('Overlay init failed:', err);
    await closeScreenshotOverlay();
    return;
  }

  const blob = new Blob([pngBuffer], { type: 'image/png' });
  const bitmap = await createImageBitmap(blob);

  app.innerHTML = `
    <div class="overlay-root mode-${tool}" id="overlay-root">
      <canvas id="overlay-canvas" class="overlay-canvas"></canvas>
      <div id="overlay-size-badge" class="overlay-size-badge"></div>
      <input id="overlay-text-editor" class="overlay-text-editor" type="text" placeholder="${tr('Текст…', 'Text…')}" />
      <div id="overlay-toolbar" class="overlay-toolbar"></div>
      <div id="picker-hud" class="picker-hud">
        <canvas id="picker-loupe-canvas" class="picker-loupe-canvas" width="135" height="135"></canvas>
        <div class="picker-label">
          <span id="picker-swatch" class="picker-swatch"></span>
          <span id="picker-text">#FFFFFF · RGB(255, 255, 255)</span>
        </div>
      </div>
      <div id="overlay-hint-bar" class="overlay-hint-bar"></div>
    </div>
  `;

  const canvas = document.getElementById('overlay-canvas') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    await closeScreenshotOverlay();
    return;
  }

  canvas.width = meta.width;
  canvas.height = meta.height;

  const sizeBadge = document.getElementById('overlay-size-badge') as HTMLElement;
  const toolbar = document.getElementById('overlay-toolbar') as HTMLElement;
  const textEditor = document.getElementById('overlay-text-editor') as HTMLInputElement;
  const hintBar = document.getElementById('overlay-hint-bar') as HTMLElement;
  const pickerHud = document.getElementById('picker-hud') as HTMLElement;
  const loupeCanvas = document.getElementById('picker-loupe-canvas') as HTMLCanvasElement;
  const loupeCtx = loupeCanvas.getContext('2d');
  const pickerSwatch = document.getElementById('picker-swatch') as HTMLElement;
  const pickerText = document.getElementById('picker-text') as HTMLElement;

  let selection: RectBox | null = null;
  let activeDrawTool: DrawTool = 'select';
  let activeColor = PALETTE[0];
  let strokeSize = SIZES[1];
  let undoStack: AnnotationOp[] = [];
  let redoStack: AnnotationOp[] = [];
  let draftOp: AnnotationOp | null = null;
  let busy = false;

  // Хранение состояния мыши
  let dragKind:
    | 'none'
    | 'create-selection'
    | 'move-selection'
    | 'resize-selection'
    | 'draw' = 'none';
  let activeHandle: HandleId | null = null;
  let dragStartImg = { x: 0, y: 0 };
  let selectionSnapshot: RectBox | null = null;
  let pendingTextPoint: { x: number; y: number } | null = null;
  let textOpenedAt = 0;
  let recordFps: 30 | 60 = 30;

  // Для пипетки создаём оффскрин-копию экрана, чтобы читать 15x15 px быстро и без аллокаций
  let pickerSrcCtx: CanvasRenderingContext2D | null = null;
  if (tool === 'picker') {
    const off = document.createElement('canvas');
    off.width = meta.width;
    off.height = meta.height;
    pickerSrcCtx = off.getContext('2d', { willReadFrequently: true });
    pickerSrcCtx?.drawImage(bitmap, 0, 0);
    pickerHud.style.display = 'flex';
  }

  const toImgX = (clientX: number): number =>
    Math.round((clientX / Math.max(1, window.innerWidth)) * meta.width);
  const toImgY = (clientY: number): number =>
    Math.round((clientY / Math.max(1, window.innerHeight)) * meta.height);
  const toCssX = (imgX: number): number => (imgX / meta.width) * window.innerWidth;
  const toCssY = (imgY: number): number => (imgY / meta.height) * window.innerHeight;
  const scaleFactor = (): number => meta.width / Math.max(1, window.innerWidth);

  const cleanupAndClose = async (): Promise<void> => {
    if (busy) return;
    busy = true;
    bitmap.close();
    await closeScreenshotOverlay();
  };

  // Подсказка вверху экрана для разных режимов
  const renderHint = (): void => {
    if (tool === 'ocr') {
      hintBar.innerHTML = `
        <span>${tr('Выделите область с текстом для OCR', 'Select an area with text for OCR')}</span>
        <button type="button" class="overlay-hint-btn is-ghost" id="btn-ov-cancel">${tr('Esc — отмена', 'Esc — cancel')}</button>
      `;
    } else if (tool === 'qr') {
      hintBar.innerHTML = `
        <span>${tr('Выделите QR-код или сканируйте весь экран', 'Select a QR code or scan the full screen')}</span>
        <button type="button" class="overlay-hint-btn" id="btn-ov-qr-full">${tr('Весь экран (Enter)', 'Full screen (Enter)')}</button>
        <button type="button" class="overlay-hint-btn is-ghost" id="btn-ov-cancel">Esc</button>
      `;
    } else if (tool === 'picker') {
      hintBar.innerHTML = `
        <span>${tr('Кликните по пикселю, чтобы скопировать HEX', 'Click a pixel to copy its HEX color')}</span>
        <button type="button" class="overlay-hint-btn is-ghost" id="btn-ov-cancel">${tr('Esc — отмена', 'Esc — cancel')}</button>
      `;
    } else if (tool === 'record') {
      if (selection) {
        hintBar.style.display = 'none';
        return;
      }
      hintBar.innerHTML = `
        <span>${tr('Выделите область для записи экрана (MP4)', 'Select a region to record screen (MP4)')}</span>
        <button type="button" class="overlay-hint-btn is-rec" id="btn-ov-rec-full">● ${tr('Весь экран (Enter)', 'Full screen (Enter)')}</button>
        <button type="button" class="overlay-hint-btn is-ghost" id="btn-ov-rec-fps">${recordFps} FPS</button>
        <button type="button" class="overlay-hint-btn is-ghost" id="btn-ov-cancel">Esc</button>
      `;
    } else if (!selection) {
      hintBar.innerHTML = `
        <span>${tr('Выделите область экрана', 'Select a screen region')}</span>
        <button type="button" class="overlay-hint-btn is-ghost" id="btn-ov-cancel">${tr('Esc — отмена', 'Esc — cancel')}</button>
      `;
    } else {
      hintBar.style.display = 'none';
      return;
    }
    hintBar.style.display = 'flex';
    document.getElementById('btn-ov-cancel')?.addEventListener('click', () => void cleanupAndClose());
    document.getElementById('btn-ov-qr-full')?.addEventListener('click', () => {
      if (busy) return;
      busy = true;
      bitmap.close();
      void runQrSelection(null);
    });
    document.getElementById('btn-ov-rec-full')?.addEventListener('click', () => {
      if (busy) return;
      busy = true;
      bitmap.close();
      void startScreenRecording(null, recordFps);
    });
    document.getElementById('btn-ov-rec-fps')?.addEventListener('click', () => {
      recordFps = recordFps === 30 ? 60 : 30;
      renderHint();
    });
  };

  const applyOp = (targetCtx: CanvasRenderingContext2D, op: AnnotationOp, ox = 0, oy = 0): void => {
    targetCtx.save();
    if (op.kind === 'blur') {
      const bx = Math.max(0, Math.round(op.x));
      const by = Math.max(0, Math.round(op.y));
      const bw = Math.max(1, Math.round(op.w));
      const bh = Math.max(1, Math.round(op.h));
      const block = 12;
      const smallW = Math.max(1, Math.round(bw / block));
      const smallH = Math.max(1, Math.round(bh / block));
      const tmp = document.createElement('canvas');
      tmp.width = smallW;
      tmp.height = smallH;
      const tctx = tmp.getContext('2d');
      if (tctx) {
        tctx.imageSmoothingEnabled = true;
        tctx.drawImage(bitmap, bx, by, bw, bh, 0, 0, smallW, smallH);
        targetCtx.imageSmoothingEnabled = false;
        targetCtx.drawImage(tmp, 0, 0, smallW, smallH, bx - ox, by - oy, bw, bh);
      }
      targetCtx.restore();
      return;
    }

    if (op.kind === 'stroke') {
      if (op.points.length < 1) {
        targetCtx.restore();
        return;
      }
      targetCtx.lineCap = 'round';
      targetCtx.lineJoin = 'round';
      targetCtx.strokeStyle = op.color;
      targetCtx.lineWidth = op.tool === 'highlighter' ? op.width * 3.4 : op.width;
      targetCtx.globalAlpha = op.tool === 'highlighter' ? 0.36 : 1;
      targetCtx.beginPath();
      targetCtx.moveTo(op.points[0].x - ox, op.points[0].y - oy);
      for (let i = 1; i < op.points.length; i += 1) {
        targetCtx.lineTo(op.points[i].x - ox, op.points[i].y - oy);
      }
      if (op.points.length === 1) {
        targetCtx.lineTo(op.points[0].x - ox + 0.1, op.points[0].y - oy + 0.1);
      }
      targetCtx.stroke();
      targetCtx.restore();
      return;
    }

    if (op.kind === 'rect') {
      const rx = Math.min(op.x1, op.x2) - ox;
      const ry = Math.min(op.y1, op.y2) - oy;
      const rw = Math.abs(op.x2 - op.x1);
      const rh = Math.abs(op.y2 - op.y1);
      targetCtx.strokeStyle = op.color;
      targetCtx.lineWidth = op.width;
      targetCtx.strokeRect(rx, ry, rw, rh);
      targetCtx.restore();
      return;
    }

    if (op.kind === 'arrow') {
      const sx = op.x1 - ox;
      const sy = op.y1 - oy;
      const ex = op.x2 - ox;
      const ey = op.y2 - oy;
      const headLen = Math.max(12, op.width * 3.2);
      const angle = Math.atan2(ey - sy, ex - sx);

      targetCtx.strokeStyle = op.color;
      targetCtx.fillStyle = op.color;
      targetCtx.lineWidth = op.width;
      targetCtx.lineCap = 'round';
      targetCtx.beginPath();
      targetCtx.moveTo(sx, sy);
      targetCtx.lineTo(ex, ey);
      targetCtx.stroke();

      targetCtx.beginPath();
      targetCtx.moveTo(ex, ey);
      targetCtx.lineTo(
        ex - headLen * Math.cos(angle - Math.PI / 6),
        ey - headLen * Math.sin(angle - Math.PI / 6),
      );
      targetCtx.lineTo(
        ex - headLen * Math.cos(angle + Math.PI / 6),
        ey - headLen * Math.sin(angle + Math.PI / 6),
      );
      targetCtx.closePath();
      targetCtx.fill();
      targetCtx.restore();
      return;
    }

    if (op.kind === 'text') {
      targetCtx.fillStyle = op.color;
      targetCtx.font = `700 ${op.size}px "Segoe UI Variable", "Segoe UI", sans-serif`;
      targetCtx.textBaseline = 'top';
      targetCtx.shadowColor = 'rgba(0,0,0,0.6)';
      targetCtx.shadowBlur = 4;
      targetCtx.fillText(op.text, op.x - ox, op.y - oy);
    }

    targetCtx.restore();
  };

  const getHandlePoints = (box: RectBox): Array<{ id: HandleId; x: number; y: number }> => {
    const mx = box.x + box.w / 2;
    const my = box.y + box.h / 2;
    return [
      { id: 'nw', x: box.x, y: box.y },
      { id: 'n', x: mx, y: box.y },
      { id: 'ne', x: box.x + box.w, y: box.y },
      { id: 'e', x: box.x + box.w, y: my },
      { id: 'se', x: box.x + box.w, y: box.y + box.h },
      { id: 's', x: mx, y: box.y + box.h },
      { id: 'sw', x: box.x, y: box.y + box.h },
      { id: 'w', x: box.x, y: my },
    ];
  };

  const redraw = (): void => {
    ctx.clearRect(0, 0, meta.width, meta.height);
    ctx.drawImage(bitmap, 0, 0);

    if (tool === 'picker') {
      return;
    }

    // Затемнение за пределами выделения
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    if (!selection || selection.w < 2 || selection.h < 2) {
      ctx.fillRect(0, 0, meta.width, meta.height);
      sizeBadge.style.display = 'none';
      return;
    }

    const { x, y, w, h } = selection;
    ctx.fillRect(0, 0, meta.width, y);
    ctx.fillRect(0, y, x, h);
    ctx.fillRect(x + w, y, meta.width - (x + w), h);
    ctx.fillRect(0, y + h, meta.width, meta.height - (y + h));

    // Ограничиваем отрисовку аннотаций выделенной областью
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    for (const op of undoStack) {
      applyOp(ctx, op);
    }
    if (draftOp) {
      applyOp(ctx, draftOp);
    }
    ctx.restore();

    // Рамка выделения
    const sf = scaleFactor();
    ctx.save();
    ctx.strokeStyle = tool === 'record' ? '#ef4444' : '#ffffff';
    ctx.lineWidth = Math.max(1.5, 1.5 * sf);
    ctx.strokeRect(x, y, w, h);

    // 8 ручек по периметру
    if (tool === 'region' || tool === 'record') {
      const hs = HANDLE_SIZE * sf;
      for (const hp of getHandlePoints(selection)) {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = Math.max(1, sf);
        ctx.fillRect(hp.x - hs / 2, hp.y - hs / 2, hs, hs);
        ctx.strokeRect(hp.x - hs / 2, hp.y - hs / 2, hs, hs);
      }
    }
    ctx.restore();

    // Плашка размеров W x H
    sizeBadge.style.display = 'block';
    sizeBadge.textContent = `${Math.round(w)} × ${Math.round(h)} px`;
    const cssX = toCssX(x);
    const cssY = toCssY(y);
    const badgeTop = cssY >= 32 ? cssY - 26 : cssY + 6;
    sizeBadge.style.left = `${Math.max(8, Math.min(window.innerWidth - 120, cssX))}px`;
    sizeBadge.style.top = `${badgeTop}px`;
  };

  const positionToolbar = (): void => {
    if (
      (tool !== 'region' && tool !== 'record') ||
      !selection ||
      selection.w < 8 ||
      selection.h < 8 ||
      dragKind === 'create-selection'
    ) {
      toolbar.classList.remove('is-visible');
      return;
    }

    toolbar.classList.add('is-visible');
    const tbRect = toolbar.getBoundingClientRect();
    const cssX = toCssX(selection.x);
    const cssY = toCssY(selection.y);
    const cssR = toCssX(selection.x + selection.w);
    const cssB = toCssY(selection.y + selection.h);

    let left = Math.max(10, Math.min(window.innerWidth - tbRect.width - 10, cssR - tbRect.width));
    if (cssX + tbRect.width <= window.innerWidth - 10 && cssR - tbRect.width < 10) {
      left = Math.max(10, cssX);
    }

    let top = cssB + 10;
    if (top + tbRect.height > window.innerHeight - 10) {
      top = cssY - tbRect.height - 10;
    }
    if (top < 10) {
      top = Math.max(10, cssB - tbRect.height - 10);
    }

    toolbar.style.left = `${Math.round(left)}px`;
    toolbar.style.top = `${Math.round(top)}px`;
  };

  const renderToolbar = (): void => {
    if (tool === 'record') {
      toolbar.innerHTML = `
        <div class="overlay-action-row">
          <button type="button" class="ov-action-btn is-rec" id="btn-ov-rec-start" title="${tr('Начать запись выбранной области (Enter)', 'Start recording selected region (Enter)')}">
            ${icons.video(14)}
            <span>${tr('Начать запись', 'Start recording')}</span>
          </button>
          <button type="button" class="ov-action-btn" id="btn-ov-rec-fps-tb" title="${tr('Частота кадров', 'Frame rate')}">
            <span>${recordFps} FPS</span>
          </button>
          <button type="button" class="ov-action-btn is-danger" id="btn-ov-close" title="${tr('Отмена (Esc)', 'Cancel (Esc)')}">
            ${icons.close(14)}
          </button>
        </div>
      `;
      positionToolbar();
      return;
    }

    if (tool !== 'region') return;

    const toolButtons: Array<{ id: DrawTool; icon: string; title: string }> = [
      { id: 'select', icon: icons.pointer(14), title: tr('Правка рамки', 'Adjust frame') },
      { id: 'pencil', icon: icons.pencil(14), title: tr('Карандаш', 'Pencil') },
      { id: 'arrow', icon: icons.arrow(14), title: tr('Стрелка', 'Arrow') },
      { id: 'rect', icon: icons.rect(14), title: tr('Прямоугольник', 'Rectangle') },
      { id: 'highlighter', icon: icons.highlighter(14), title: tr('Маркер', 'Highlighter') },
      { id: 'blur', icon: icons.blurGrid(14), title: tr('Размытие', 'Blur / pixelate') },
      { id: 'text', icon: icons.text(14), title: tr('Текст', 'Text') },
    ];

    toolbar.innerHTML = `
      <div class="overlay-tool-row">
        ${toolButtons
          .map(
            (b) => `
          <button
            type="button"
            class="ov-btn ${activeDrawTool === b.id ? 'is-active' : ''}"
            data-ov-tool="${b.id}"
            title="${b.title}"
          >${b.icon}</button>
        `,
          )
          .join('')}
        <span class="ov-sep"></span>
        <button type="button" class="ov-btn" id="btn-ov-undo" title="${tr('Отменить (Ctrl+Z)', 'Undo (Ctrl+Z)')}" ${undoStack.length === 0 ? 'disabled' : ''}>
          ${icons.undo(14)}
        </button>
        <button type="button" class="ov-btn" id="btn-ov-redo" title="${tr('Повторить (Ctrl+Y)', 'Redo (Ctrl+Y)')}" ${redoStack.length === 0 ? 'disabled' : ''}>
          ${icons.redo(14)}
        </button>
        <span class="ov-sep"></span>
        <div class="ov-colors">
          ${PALETTE.map(
            (c) => `
            <button
              type="button"
              class="ov-swatch ${activeColor === c ? 'is-active' : ''}"
              data-ov-color="${c}"
              style="background:${c}"
              title="${tr('Цвет', 'Color')}"
            ></button>
          `,
          ).join('')}
        </div>
        <span class="ov-sep"></span>
        ${SIZES.map(
          (sz) => `
          <button
            type="button"
            class="ov-size-btn ${strokeSize === sz ? 'is-active' : ''}"
            data-ov-size="${sz}"
            title="${tr('Толщина', 'Thickness')}"
          ><span class="ov-size-dot" style="width:${sz + 3}px;height:${sz + 3}px"></span></button>
        `,
        ).join('')}
      </div>
      <div class="overlay-tool-row">
        <button type="button" class="ov-btn is-primary" data-ov-action="copy" title="${tr('Копировать в буфер (Ctrl+C)', 'Copy to clipboard (Ctrl+C)')}">
          ${icons.copy(13)} <span>${tr('Копировать', 'Copy')}</span>
        </button>
        <button type="button" class="ov-btn" data-ov-action="save" title="${tr('Сохранить в Pictures\\Island (Ctrl+S)', 'Save to Pictures\\Island (Ctrl+S)')}">
          ${icons.download(13)} <span>${tr('Сохранить', 'Save')}</span>
        </button>
        <button type="button" class="ov-btn" data-ov-action="pin" title="${tr('Закрепить поверх экрана', 'Pin on top of screen')}">
          ${icons.pin(13)} <span>${tr('Закрепить', 'Pin')}</span>
        </button>
        <button type="button" class="ov-btn" data-ov-action="to_island" title="${tr('Отправить в историю буфера острова', 'Save to Island clipboard history')}">
          ${icons.clipboard(13)} <span>${tr('В буфер острова', 'To Island clipboard')}</span>
        </button>
        <span style="flex:1"></span>
        <button type="button" class="ov-btn is-danger" id="btn-ov-close" title="${tr('Отмена (Esc)', 'Cancel (Esc)')}">
          ${icons.close(14)}
        </button>
      </div>
    `;

    positionToolbar();
  };

  const commitPendingText = (): void => {
    if (!pendingTextPoint) return;
    const val = textEditor.value.trim();
    textEditor.style.display = 'none';
    const pt = pendingTextPoint;
    pendingTextPoint = null;
    if (val) {
      const fontSize = Math.round((strokeSize * 2 + 14) * scaleFactor());
      undoStack.push({
        kind: 'text',
        color: activeColor,
        size: fontSize,
        x: pt.x,
        y: pt.y,
        text: val,
      });
      redoStack = [];
      renderToolbar();
      redraw();
    }
  };

  const exportSelection = async (action: RegionCompleteAction): Promise<void> => {
    if (busy || !selection || selection.w < 2 || selection.h < 2) return;
    commitPendingText();
    busy = true;

    const cw = Math.max(1, Math.round(selection.w));
    const ch = Math.max(1, Math.round(selection.h));
    const cx = Math.max(0, Math.round(selection.x));
    const cy = Math.max(0, Math.round(selection.y));

    const out = document.createElement('canvas');
    out.width = cw;
    out.height = ch;
    const octx = out.getContext('2d');
    if (!octx) {
      bitmap.close();
      await closeScreenshotOverlay();
      return;
    }

    octx.drawImage(bitmap, cx, cy, cw, ch, 0, 0, cw, ch);
    for (const op of undoStack) {
      applyOp(octx, op, cx, cy);
    }

    const dataUrl = out.toDataURL('image/png');
    bitmap.close();

    try {
      await completeScreenshotRegion(action, dataUrl, cx, cy, cw, ch);
    } catch (err) {
      console.error('Complete region error:', err);
      await closeScreenshotOverlay();
    }
  };

  toolbar.addEventListener('mousedown', (e) => {
    // Сохраняем фокус на активном поле ввода текста при клике по панели инструментов
    e.preventDefault();
  });

  toolbar.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;

    if (target.closest('#btn-ov-rec-start')) {
      if (busy || !selection || selection.w < 16 || selection.h < 16) return;
      const box = selection;
      busy = true;
      bitmap.close();
      void startScreenRecording(
        [
          Math.round(meta.vx + box.x),
          Math.round(meta.vy + box.y),
          Math.round(box.w),
          Math.round(box.h),
        ],
        recordFps,
      );
      return;
    }
    if (target.closest('#btn-ov-rec-fps-tb')) {
      recordFps = recordFps === 30 ? 60 : 30;
      renderToolbar();
      return;
    }

    const toolBtn = target.closest<HTMLButtonElement>('[data-ov-tool]');
    if (toolBtn) {
      commitPendingText();
      activeDrawTool = (toolBtn.dataset.ovTool as DrawTool) ?? 'select';
      renderToolbar();
      return;
    }

    const colorBtn = target.closest<HTMLButtonElement>('[data-ov-color]');
    if (colorBtn && colorBtn.dataset.ovColor) {
      activeColor = colorBtn.dataset.ovColor;
      if (pendingTextPoint !== null) {
        textEditor.style.color = activeColor;
        textEditor.focus();
      }
      renderToolbar();
      return;
    }

    const sizeBtn = target.closest<HTMLButtonElement>('[data-ov-size]');
    if (sizeBtn) {
      strokeSize = Number(sizeBtn.dataset.ovSize ?? '6');
      if (pendingTextPoint !== null) {
        textEditor.style.fontSize = `${strokeSize * 2 + 14}px`;
        textEditor.focus();
      }
      renderToolbar();
      return;
    }

    if (target.closest('#btn-ov-undo')) {
      commitPendingText();
      const popped = undoStack.pop();
      if (popped) redoStack.push(popped);
      renderToolbar();
      redraw();
      return;
    }

    if (target.closest('#btn-ov-redo')) {
      commitPendingText();
      const restored = redoStack.pop();
      if (restored) undoStack.push(restored);
      renderToolbar();
      redraw();
      return;
    }

    if (target.closest('#btn-ov-close')) {
      void cleanupAndClose();
      return;
    }

    const actionBtn = target.closest<HTMLButtonElement>('[data-ov-action]');
    if (actionBtn) {
      const action = actionBtn.dataset.ovAction as RegionCompleteAction | undefined;
      if (action) {
        void exportSelection(action);
      }
    }
  });

  textEditor.addEventListener('mousedown', (e) => {
    e.stopPropagation();
  });
  textEditor.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  textEditor.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      commitPendingText();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      pendingTextPoint = null;
      textEditor.style.display = 'none';
    }
  });
  textEditor.addEventListener('blur', () => {
    if (!pendingTextPoint) return;
    if (performance.now() - textOpenedAt < 120) {
      textEditor.focus();
      return;
    }
    commitPendingText();
  });

  const hitHandle = (box: RectBox, ix: number, iy: number): HandleId | null => {
    const tol = 10 * scaleFactor();
    for (const hp of getHandlePoints(box)) {
      if (Math.abs(ix - hp.x) <= tol && Math.abs(iy - hp.y) <= tol) {
        return hp.id;
      }
    }
    return null;
  };

  const insideBox = (box: RectBox, ix: number, iy: number): boolean =>
    ix >= box.x && ix <= box.x + box.w && iy >= box.y && iy <= box.y + box.h;

  const updatePickerLoupe = (clientX: number, clientY: number): { r: number; g: number; b: number } => {
    const ix = Math.max(0, Math.min(meta.width - 1, toImgX(clientX)));
    const iy = Math.max(0, Math.min(meta.height - 1, toImgY(clientY)));
    let r = 0;
    let g = 0;
    let b = 0;

    if (pickerSrcCtx && loupeCtx) {
      const grid = 15;
      const half = 7;
      const cell = 135 / grid; // 9px (9x увеличение)
      loupeCtx.clearRect(0, 0, 135, 135);
      loupeCtx.fillStyle = '#000000';
      loupeCtx.fillRect(0, 0, 135, 135);

      for (let dy = -half; dy <= half; dy += 1) {
        for (let dx = -half; dx <= half; dx += 1) {
          const px = ix + dx;
          const py = iy + dy;
          if (px < 0 || py < 0 || px >= meta.width || py >= meta.height) continue;
          const data = pickerSrcCtx.getImageData(px, py, 1, 1).data;
          if (dx === 0 && dy === 0) {
            r = data[0];
            g = data[1];
            b = data[2];
          }
          loupeCtx.fillStyle = `rgb(${data[0]}, ${data[1]}, ${data[2]})`;
          loupeCtx.fillRect((dx + half) * cell, (dy + half) * cell, cell, cell);
        }
      }

      // Сетка и прицел в центре
      loupeCtx.strokeStyle = 'rgba(255,255,255,0.12)';
      loupeCtx.lineWidth = 1;
      for (let i = 0; i <= grid; i += 1) {
        const p = i * cell;
        loupeCtx.beginPath();
        loupeCtx.moveTo(p, 0);
        loupeCtx.lineTo(p, 135);
        loupeCtx.stroke();
        loupeCtx.beginPath();
        loupeCtx.moveTo(0, p);
        loupeCtx.lineTo(135, p);
        loupeCtx.stroke();
      }
      loupeCtx.strokeStyle = '#ffffff';
      loupeCtx.lineWidth = 1.5;
      loupeCtx.strokeRect(half * cell, half * cell, cell, cell);
    }

    const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
    pickerSwatch.style.background = hex;
    pickerText.textContent = `${hex} · RGB(${r}, ${g}, ${b})`;

    const hudLeft = clientX + 165 > window.innerWidth ? clientX - 155 : clientX + 20;
    const hudTop = clientY + 180 > window.innerHeight ? clientY - 175 : clientY + 18;
    pickerHud.style.left = `${Math.max(8, hudLeft)}px`;
    pickerHud.style.top = `${Math.max(8, hudTop)}px`;
    return { r, g, b };
  };

  canvas.addEventListener('mousedown', (e) => {
    if (busy) return;
    if (e.button === 2) {
      void cleanupAndClose();
      return;
    }
    if (e.button !== 0) return;

    if (tool === 'picker') {
      const { r, g, b } = updatePickerLoupe(e.clientX, e.clientY);
      busy = true;
      bitmap.close();
      void completeColorPicker(r, g, b);
      return;
    }

    const ix = toImgX(e.clientX);
    const iy = toImgY(e.clientY);
    dragStartImg = { x: ix, y: iy };

    if (!selection || (tool !== 'region' && tool !== 'record' && !insideBox(selection, ix, iy))) {
      selection = { x: ix, y: iy, w: 0, h: 0 };
      selectionSnapshot = { ...selection };
      dragKind = 'create-selection';
      toolbar.classList.remove('is-visible');
      renderHint();
      redraw();
      return;
    }

    if (tool === 'record') {
      const handle = hitHandle(selection, ix, iy);
      if (handle) {
        dragKind = 'resize-selection';
        activeHandle = handle;
        selectionSnapshot = { ...selection };
        return;
      }
      if (insideBox(selection, ix, iy)) {
        dragKind = 'move-selection';
        selectionSnapshot = { ...selection };
        return;
      }
      selection = { x: ix, y: iy, w: 0, h: 0 };
      selectionSnapshot = { ...selection };
      dragKind = 'create-selection';
      toolbar.classList.remove('is-visible');
      redraw();
      return;
    }

    if (tool === 'region') {
      if (activeDrawTool === 'text') {
        e.preventDefault();
        if (!insideBox(selection, ix, iy)) {
          commitPendingText();
          return;
        }
        if (pendingTextPoint !== null) {
          commitPendingText();
        }
        const cssFontSize = strokeSize * 2 + 14;
        const editorLeft = Math.max(8, Math.min(window.innerWidth - 136, e.clientX));
        const editorTop = Math.max(8, Math.min(window.innerHeight - 40, e.clientY - 12));
        pendingTextPoint = { x: toImgX(editorLeft + 6), y: toImgY(editorTop + 3) };
        textOpenedAt = performance.now();
        textEditor.value = '';
        textEditor.style.color = activeColor;
        textEditor.style.fontSize = `${cssFontSize}px`;
        textEditor.style.left = `${editorLeft}px`;
        textEditor.style.top = `${editorTop}px`;
        textEditor.style.display = 'block';
        textEditor.focus();
        window.requestAnimationFrame(() => {
          if (pendingTextPoint) {
            textEditor.focus();
          }
        });
        return;
      }

      if (activeDrawTool !== 'select' && insideBox(selection, ix, iy)) {
        dragKind = 'draw';
        const scaledWidth = strokeSize * scaleFactor();
        if (activeDrawTool === 'pencil' || activeDrawTool === 'highlighter') {
          draftOp = {
            kind: 'stroke',
            tool: activeDrawTool,
            color: activeColor,
            width: scaledWidth,
            points: [{ x: ix, y: iy }],
          };
        } else if (activeDrawTool === 'arrow' || activeDrawTool === 'rect') {
          draftOp = {
            kind: activeDrawTool,
            color: activeColor,
            width: scaledWidth,
            x1: ix,
            y1: iy,
            x2: ix,
            y2: iy,
          };
        } else if (activeDrawTool === 'blur') {
          draftOp = { kind: 'blur', x: ix, y: iy, w: 1, h: 1 };
        }
        redraw();
        return;
      }

      const handle = hitHandle(selection, ix, iy);
      if (handle) {
        dragKind = 'resize-selection';
        activeHandle = handle;
        selectionSnapshot = { ...selection };
        return;
      }

      if (insideBox(selection, ix, iy)) {
        dragKind = 'move-selection';
        selectionSnapshot = { ...selection };
        return;
      }

      // Клик мимо области — начинаем новое выделение
      undoStack = [];
      redoStack = [];
      selection = { x: ix, y: iy, w: 0, h: 0 };
      selectionSnapshot = { ...selection };
      dragKind = 'create-selection';
      toolbar.classList.remove('is-visible');
      redraw();
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (busy) return;
    if (tool === 'picker') {
      updatePickerLoupe(e.clientX, e.clientY);
      return;
    }

    const ix = Math.max(0, Math.min(meta.width, toImgX(e.clientX)));
    const iy = Math.max(0, Math.min(meta.height, toImgY(e.clientY)));

    if (dragKind === 'none') {
      if ((tool === 'region' || tool === 'record') && selection) {
        if (tool === 'region' && activeDrawTool !== 'select' && insideBox(selection, ix, iy)) {
          canvas.style.cursor = 'crosshair';
        } else {
          const handle = hitHandle(selection, ix, iy);
          if (handle) {
            canvas.style.cursor = `${handle}-resize`;
          } else if (insideBox(selection, ix, iy)) {
            canvas.style.cursor = 'move';
          } else {
            canvas.style.cursor = 'crosshair';
          }
        }
      } else {
        canvas.style.cursor = 'crosshair';
      }
      return;
    }

    if (dragKind === 'create-selection') {
      const x = Math.min(dragStartImg.x, ix);
      const y = Math.min(dragStartImg.y, iy);
      const w = Math.abs(ix - dragStartImg.x);
      const h = Math.abs(iy - dragStartImg.y);
      selection = { x, y, w, h };
      redraw();
      return;
    }

    if (dragKind === 'move-selection' && selectionSnapshot) {
      const dx = ix - dragStartImg.x;
      const dy = iy - dragStartImg.y;
      const nx = Math.max(0, Math.min(meta.width - selectionSnapshot.w, selectionSnapshot.x + dx));
      const ny = Math.max(0, Math.min(meta.height - selectionSnapshot.h, selectionSnapshot.y + dy));
      selection = { ...selectionSnapshot, x: nx, y: ny };
      redraw();
      positionToolbar();
      return;
    }

    if (dragKind === 'resize-selection' && selectionSnapshot && activeHandle) {
      let left = selectionSnapshot.x;
      let top = selectionSnapshot.y;
      let right = selectionSnapshot.x + selectionSnapshot.w;
      let bottom = selectionSnapshot.y + selectionSnapshot.h;

      if (activeHandle.includes('w')) left = Math.min(right - 8, ix);
      if (activeHandle.includes('e')) right = Math.max(left + 8, ix);
      if (activeHandle.includes('n')) top = Math.min(bottom - 8, iy);
      if (activeHandle.includes('s')) bottom = Math.max(top + 8, iy);

      selection = { x: left, y: top, w: right - left, h: bottom - top };
      redraw();
      positionToolbar();
      return;
    }

    if (dragKind === 'draw' && draftOp) {
      if (draftOp.kind === 'stroke') {
        draftOp.points.push({ x: ix, y: iy });
      } else if (draftOp.kind === 'arrow' || draftOp.kind === 'rect') {
        draftOp.x2 = ix;
        draftOp.y2 = iy;
      } else if (draftOp.kind === 'blur') {
        draftOp.x = Math.min(dragStartImg.x, ix);
        draftOp.y = Math.min(dragStartImg.y, iy);
        draftOp.w = Math.max(4, Math.abs(ix - dragStartImg.x));
        draftOp.h = Math.max(4, Math.abs(iy - dragStartImg.y));
      }
      redraw();
    }
  });

  window.addEventListener('mouseup', () => {
    if (busy || dragKind === 'none') return;
    const prevKind = dragKind;
    dragKind = 'none';
    activeHandle = null;
    selectionSnapshot = null;

    if (prevKind === 'draw' && draftOp) {
      undoStack.push(draftOp);
      redoStack = [];
      draftOp = null;
      renderToolbar();
      redraw();
      return;
    }

    if (prevKind === 'create-selection') {
      if (!selection || selection.w < 8 || selection.h < 8) {
        selection = null;
        renderHint();
        redraw();
        return;
      }

      if (tool === 'ocr') {
        const box = selection;
        busy = true;
        bitmap.close();
        void runOcrSelection(box.x, box.y, box.w, box.h);
        return;
      }

      if (tool === 'qr') {
        const box = selection;
        busy = true;
        bitmap.close();
        void runQrSelection([box.x, box.y, box.w, box.h]);
        return;
      }

      renderHint();
      renderToolbar();
      redraw();
    }
  });

  window.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    void cleanupAndClose();
  });

  window.addEventListener('keydown', (e) => {
    if (busy) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      void cleanupAndClose();
      return;
    }

    if (tool === 'qr' && e.key === 'Enter') {
      e.preventDefault();
      busy = true;
      bitmap.close();
      void runQrSelection(null);
      return;
    }

    if (tool === 'record' && e.key === 'Enter') {
      e.preventDefault();
      busy = true;
      bitmap.close();
      if (selection && selection.w >= 16 && selection.h >= 16) {
        void startScreenRecording(
          [
            Math.round(meta.vx + selection.x),
            Math.round(meta.vy + selection.y),
            Math.round(selection.w),
            Math.round(selection.h),
          ],
          recordFps,
        );
      } else {
        void startScreenRecording(null, recordFps);
      }
      return;
    }

    if (tool === 'region' && selection) {
      if (e.ctrlKey && e.code === 'KeyZ') {
        e.preventDefault();
        commitPendingText();
        const popped = undoStack.pop();
        if (popped) redoStack.push(popped);
        renderToolbar();
        redraw();
      } else if (e.ctrlKey && e.code === 'KeyY') {
        e.preventDefault();
        commitPendingText();
        const restored = redoStack.pop();
        if (restored) undoStack.push(restored);
        renderToolbar();
        redraw();
      } else if (e.ctrlKey && e.code === 'KeyC') {
        e.preventDefault();
        void exportSelection('copy');
      } else if (e.ctrlKey && e.code === 'KeyS') {
        e.preventDefault();
        void exportSelection('save');
      }
    }
  });

  renderHint();
  redraw();
}
