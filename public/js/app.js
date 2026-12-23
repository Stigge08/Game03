// The game as an app: installed on a phone or computer, full screen, kept up to date, the screen kept awake.
// Installing and the worker need https (or this computer itself); over plain http the page works as an ordinary one.
import { installPrompt, purgeWorker, registerWorker } from '../../fieldkit/client/pwa.js';

export const standalone = () => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true;
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// onUpdate(): a new version has arrived and a reload brings it
export async function worker(onUpdate) {
  if (!('serviceWorker' in navigator)) return;
  try {   // `npm run dev` has none: a worker left from `npm start` on the same address would keep serving old files
    const r = await fetch('/sw.js', { method: 'HEAD', cache: 'no-store' });
    if (r.ok) registerWorker({ onUpdate }); else if (r.status === 404 && navigator.serviceWorker.controller) { await purgeWorker(); location.reload(); }
  } catch { /* offline: whatever is installed stays */ }
}
export function installButton(button, note) {
  if (standalone()) return; installPrompt((prompt) => { button.hidden = false; button.onclick = () => { if (prompt()) button.hidden = true; }; });
  if (isIOS()) { note.hidden = false; note.textContent = 'To install the game, press Share, then Add to Home Screen.'; }
}
export const canFill = () => !!document.documentElement.requestFullscreen && !standalone();
export async function fill() {   // full screen, and a phone kept sideways
  if (document.fullscreenElement) return document.exitFullscreen();
  try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape'); } catch { /* not allowed here */ }
}
let awake = null;
export async function stayAwake() { try { if (!document.hidden && (!awake || awake.released)) awake = await navigator.wakeLock?.request('screen'); } catch { /* not allowed now */ } }
