import './overlay.css';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { setLang, tr } from '../../core/i18n';
import { closePinWindow, getConfig, getPinnedImage } from '../../core/ipc';

// Загружает закреплённый поверх всех окон фрагмент скриншота
export async function bootstrapPinWindow(id: string | null): Promise<void> {
  const app = document.getElementById('app');
  if (!app || !id) {
    if (id) await closePinWindow(id);
    return;
  }

  let imgUrl = '';
  try {
    const [buf, cfg] = await Promise.all([getPinnedImage(id), getConfig().catch(() => null)]);
    if (cfg?.language) setLang(cfg.language);
    imgUrl = URL.createObjectURL(new Blob([buf], { type: 'image/png' }));
  } catch (err) {
    console.error('Failed to load pinned image:', err);
    await closePinWindow(id);
    return;
  }

  app.innerHTML = `
    <div class="pin-root" id="pin-root">
      <img class="pin-image" src="${imgUrl}" alt="" />
      <div class="pin-tip">${tr('Потяни · Клик закрыть', 'Drag · Click to close')}</div>
    </div>
  `;

  const root = document.getElementById('pin-root') as HTMLElement;
  const win = getCurrentWebviewWindow();
  let pointerDown = false;
  let dragged = false;
  let startX = 0;
  let startY = 0;

  const closeSelf = (): void => {
    URL.revokeObjectURL(imgUrl);
    void closePinWindow(id);
  };

  root.addEventListener('mousedown', (e) => {
    if (e.button === 2) {
      closeSelf();
      return;
    }
    if (e.button !== 0) return;
    pointerDown = true;
    dragged = false;
    startX = e.screenX;
    startY = e.screenY;
  });

  window.addEventListener('mousemove', (e) => {
    if (!pointerDown || dragged) return;
    if (Math.hypot(e.screenX - startX, e.screenY - startY) >= 4) {
      dragged = true;
      pointerDown = false;
      void win.startDragging();
    }
  });

  window.addEventListener('mouseup', () => {
    if (!pointerDown) return;
    pointerDown = false;
    if (!dragged) {
      closeSelf();
    }
  });

  root.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    closeSelf();
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeSelf();
    }
  });
}
