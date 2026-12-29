import { ribbons } from '/shared/awards.js';

import { achievements } from '/shared/career.js';
import { medalSvg, serviceRibbon } from './medals.js';

// Shared artwork, encoded once per ribbon to avoid duplicate SVG gradient IDs on the board.
const images = [];
function ribbonImage(id) {
  const svg = serviceRibbon(id,112,30).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none" ');
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}
export function ribbonBar(id, n) {
  const bar = document.createElement('span'), rule = ribbons[id];
  bar.className = 'serviceBar';
  bar.style.backgroundImage = images[id] ||= ribbonImage(id);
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
  constructor(root = document.body) {
    this.queue = [];
    this.node = document.createElement('div');
    this.node.className = 'awardFeed';
    this.node.setAttribute('role','status');
    this.node.hidden = true;
    root.append(this.node);
  }
  tick(now, player, sound, finished = false) {
    if (!player || finished) {
      this.player = player;
      this.node.hidden = true;
      this.queue.length = 0;
      this.until = 0;
      return;
    }
    if (player !== this.player) {
      const previous = this.player;
      this.player = player;
      if (previous) {
        const old = previous.earned;
        const prior = previous.unlocks || [];
        if (Object.keys(old).some(k => !(k in player.earned)) || prior.some(i => !player.unlocks?.includes(i))) {
          this.queue.length = 0;
          this.until = 0;
        }
        for (const i of player.unlocks || []) {
          if (!prior.includes(i) && achievements[i]) this.queue.push({ goal:achievements[i] });
        }
        for (const [id,n] of Object.entries(player.earned)) {
          if (n > (old[id] || 0)) this.queue.push({ id,n });
        }
      }
    }
    if (now < this.until) return;
    this.node.hidden = !this.queue.length;
    if (this.node.hidden) return;
    const { id,n,goal } = this.queue.shift();
    const title = document.createElement('strong');
    if (goal) {
      const medal = document.createElement('span');
      medal.className = 'liveMedal';
      medal.innerHTML = medalSvg(goal.art,36,goal.id);
      title.textContent = goal.name;
      this.node.replaceChildren(medal, title, 'Milestone reached · XP on match completion');
    } else {
      const rule = ribbons[id];
      title.textContent = rule.name + (n > 1 ? ' ×' + n : '');
      this.node.replaceChildren(ribbonBar(id,1), title, rule.desc);
    }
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
