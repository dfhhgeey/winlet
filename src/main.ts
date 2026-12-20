import './styles/main.css';

const urlParams = new URLSearchParams(window.location.search);
const windowMode = urlParams.get('mode');

if (windowMode === 'overlay') {
  void import('./modules/screenshot/overlay').then((m) =>
    m.bootstrapOverlay(urlParams.get('tool')),
  );
} else if (windowMode === 'pin') {
  void import('./modules/screenshot/pin').then((m) =>
    m.bootstrapPinWindow(urlParams.get('id')),
  );
} else if (windowMode === 'settings') {
  void import('./settings').then((m) => m.bootstrapSettingsWindow());
} else if (windowMode === 'command') {
  void import('./modules/command').then((m) => m.bootstrapCommandPalette());
} else {
  void import('./app/bootstrap').then((m) => m.bootstrapIsland());
}
