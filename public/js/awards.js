import { ribbons } from '/shared/awards.js';

// Original service bars. Six grounds and five centre stripes.
const grounds = ['#903b37','#285c78','#426a50','#584978','#92612a','#276867'];
const stripes = ['#ffc15a','#b9efff','#ec9880','#a2e3b2','#fff6cb','#e784ad'];
export function ribbonBar(id, n) {
  const bar = document.createElement('span'), rule = ribbons[id];
  bar.className = 'serviceBar';
  bar.style.setProperty('--ground', grounds[id % 6]);
  bar.style.setProperty('--stripe', stripes[Math.floor(id / 6)]);
  bar.setAttribute('role', 'img');
  bar.setAttribute('aria-label', rule.name + ' ×' + n + ' · ' + rule.desc);
  bar.onpointerenter = () => explain(bar, rule, n);
  bar.onpointerleave = hideTip;
  bar.onpointercancel = hideTip;
  if (n > 1) bar.textContent = '×' + n;
  return bar;
}
export function collection(earned, limit = Infinity) {
  const line = document.createElement('span');
  line.className = 'collection';
  const entries = Object.entries(earned || {}).reverse();
  for (const [id, n] of entries.slice(0, limit)) {
    const bar = ribbonBar(id, n);
    line.append(bar);
    if (limit === Infinity) line.append(ribbons[id].name);
  }
  if (entries.length > limit) line.append('+' + (entries.length - limit));
  return line;
}

// Adapted from sittzon/gridline f28df3a public/js/hud.js medalTick.
// Queue changes to personal totals, keeping the crosshair clear.
export class AwardFeed {
  constructor() {
    this.queue = [];
    this.node = document.createElement('div');
    this.node.id = 'awardFeed';
    this.node.setAttribute('role','status');
    this.node.hidden = true;
    document.body.append(this.node);
  }
  tick(now, player, sound) {
    if (!player) return;
    if (player !== this.player) {
      const old = this.player?.earned;
      this.player = player;
      if (old && Object.keys(old).some((k) => !(k in player.earned))) {
        this.queue = [];
        this.until = 0;
      }
      if (old) for (const [id,n] of Object.entries(player.earned)) {
        if (n > (old[id] || 0)) this.queue.push([id,n]);
      }
    }
    if (now < this.until) return;
    this.node.hidden = !this.queue.length;
    if (this.node.hidden) return;
    const [id,n] = this.queue.shift(), rule = ribbons[id];
    const title = document.createElement('strong');
    title.textContent = rule.name + (n > 1 ? ' ×' + n : '');
    this.node.replaceChildren(ribbonBar(id,1), title, rule.desc);
    this.until = now + 3000;
    sound.pick();
  }
}

// Outside the scrolling scoreboard so a row at its edge can show the full rule.
let tip, anchor;
function hideTip() {
  if (tip) tip.hidden = true;
  anchor = null;
}
function explain(bar, rule, n) {
  if (!tip) {
    tip = document.createElement('div');
    tip.id = 'ribbonTip';
    tip.setAttribute('role', 'tooltip');
    document.body.append(tip);
    document.addEventListener('scroll', hideTip, true);
    window.addEventListener('resize', hideTip);
    window.addEventListener('blur', hideTip);
    document.addEventListener('pointerdown', hideTip);
  }
  anchor = bar;
  const title = document.createElement('strong');
  title.textContent = rule.name + ' ×' + n;
  tip.replaceChildren(title, rule.desc);
  tip.hidden = false;
  const r = bar.getBoundingClientRect();
  const x = (r.left + r.right - tip.offsetWidth) / 2;
  tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, x)) + 'px';
  tip.style.top = (r.top > tip.offsetHeight + 12 ? r.top - tip.offsetHeight - 8 : r.bottom + 8) + 'px';
  // Live updates can replace a hovered row without firing pointerleave.
  const check = () => {
    if (anchor !== bar) return;
    if (!bar.isConnected || !bar.getClientRects().length) hideTip();
    else requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
}
