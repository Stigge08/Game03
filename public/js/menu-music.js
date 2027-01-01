import { Score } from './score.js';
import { keep, volume } from './volumes.js';

const theme = 'the-last-stand';
const curtain = document.querySelector('#opening');
const start = curtain.querySelector('button');
const level = () => volume('all') * volume('music');
const menu = document.querySelectorAll('body > :not(#opening)');
let context, score, timeout, waiting = false, browsing = false;
let position = Number(sessionStorage.getItem('game03.music.position')) || 0;
sessionStorage.removeItem('game03.music.position');

function remember() {
  const voice = score?.voice;
  if (voice?.file === theme) position = (context.currentTime - voice.now + voice.offset) % voice.source.buffer.duration;
}

export function browseMusic(on) {
  if (!score || browsing === on || (on && !level())) return;
  browsing = on;
  if (on) remember();
  score.play(on ? 'menu_ambient' : theme, { loop:true, offset:on ? 0 : position, fade:1.2 });
}

export function joinMusic() {
  remember();
  sessionStorage.setItem('game03.music.position', String(position));
  score?.volume(0);
}
addEventListener('pageshow', event => { if (event.persisted) score?.volume(level()); });

function reveal() {
  clearTimeout(timeout);
  waiting = false;
  curtain.hidden = true;
  for (const item of menu) item.inert = false;
}

function begin() {
  timeout = setTimeout(reveal, 5000);
  try {
    context = new AudioContext();
    score = new Score(context, context.destination);
    score.out.gain.value = level();
    if (context.state === 'suspended') {
      waiting = true;
      start.hidden = false;
      start.focus();
      clearTimeout(timeout);
      context.resume().catch(reveal);
    }
    score.play(theme, { loop:true, offset:position, fade:position ? 0.6 : 0 }).then(at => {
      if (at === undefined || position) return reveal();
      if (curtain.hidden) return;
      function frame() {
        if (curtain.hidden) return;
        // The audio clock stands still until playback is allowed.
        if (context.state === 'running') {
          start.hidden = true;
          waiting = false;
          const elapsed = context.currentTime - at;
          if (elapsed >= 1.5) {
            curtain.classList.add('fade');
            timeout = setTimeout(reveal, 800);
            return;
          }
        }
        requestAnimationFrame(frame);
      }
      frame();
    }).catch(reveal);
  } catch { reveal(); }
}

function unlock() {
  if (!waiting) return;
  waiting = false;
  start.hidden = true;
  timeout = setTimeout(reveal, 5000);
  context.resume().catch(reveal);
}
start.onclick = unlock;
// A gamepad may have dismissed Start before the first trusted browser gesture.
function resume() {
  if (curtain.hidden && context?.state === 'suspended' && level()) context.resume().catch(() => {});
}
document.addEventListener('pointerdown', resume);
document.addEventListener('keydown', resume);
document.addEventListener('keydown', event => {
  if (curtain.hidden) return;
  event.stopImmediatePropagation();
  if (event.key === 'Escape') reveal();
  else if (!event.repeat && !event.metaKey && !event.ctrlKey) unlock();
}, true);

export function padOpening() {
  if (curtain.hidden) return false;
  // A controller may navigate even when it cannot unlock audio.
  if (waiting) unlock();
  reveal();
  document.querySelector('[data-action=play]')?.focus();
  return true;
}

export function menuVolume(id, value) {
  keep(id, value);
  if (id !== 'all' && id !== 'music') return;
  if (!context && level()) begin();
  score?.volume(level());
  if (context?.state === 'suspended') context.resume().catch(reveal);
}

if (!level() || new URLSearchParams(location.search).has('auto')) reveal();
else {
  for (const item of menu) item.inert = true;
  begin();
}
