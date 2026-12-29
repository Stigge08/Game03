// How sharp the picture is, so the game stays smooth on computers slower than ours. Told how long every frame took, it
// draws fewer points when frames are late and more again when they are not. When the processor is what is slow, fewer
// points don't help: then the picture stays sharp, and `busy` asks for less work instead. Where the browser can time the
// graphics chip (`gpu`, ms, from ChipClock) we know which it is; elsewhere we try fewer points and see if that helped.
const WINDOW = 30, LATE = 19, GOOD = 17.8, LEAST = 0.6;
export class Pace {
  constructor() { this.scale = 1; this.busy = false; this.list = []; this.time = 0; this.from = null; this.hold = 0; this.good = 0; this.rest = 6; this.raised = -1e9; this.gpu = null; }
  // ms: since the frame before. true: `scale` changed
  frame(ms) {
    this.time += ms / 1000; if (ms > 250) { this.list.length = 0; return false; }   // (the page was away)
    this.list.push(ms); if (this.list.length < WINDOW) return false;
    const late = this.list.filter((v) => v > 25).length, l = this.list.sort((a, b) => a - b).slice(0, WINDOW * 0.9), avg = l.reduce((a, b) => a + b, 0) / l.length; this.list = [];   // (without the few slowest: one hitch says nothing about points)
    if (this.skip) { this.skip = false; return false; }   // (making the new picture took time itself)
    // A picture that takes a little too long waits for the screen's next turn: one in five at 33 ms leaves the average fine.
    // When the graphics chip is the reason, a few points fewer bring them all back in time. Three in half a second are no
    // hitch: a chip without a fan has grown warm and slower, and will not get faster by waiting.
    if (avg <= LATE && this.gpu > 15 && this.time >= this.hold && late >= 3) { this.good = 0; this.busy = false; if (this.time - this.raised < 4) this.rest = Math.min(120, this.rest * 2); return this.to(Math.max(LEAST, this.scale * 0.92)); }
    if (avg > LATE) {
      this.good = 0; if (this.time < this.hold) return false;
      if (this.gpu !== null) { this.busy = this.gpu < 12; if (this.busy) return false; }
      if (this.time - this.raised < 4) this.rest = Math.min(120, this.rest * 2);   // (that was too much: longer before the next try)
      if (this.gpu === null && this.from && this.scale <= this.from.scale * 0.82) { if (avg > this.from.avg * 0.93) { const s = this.from.scale; this.from = null; this.busy = true; this.hold = this.time + 30; return this.to(s); } this.from = null; }
      this.from ??= { scale: this.scale, avg }; return this.to(Math.max(LEAST, this.scale * Math.max(0.8, Math.min(0.93, Math.sqrt(this.gpu === null ? 16 / avg : 14 / this.gpu)))));
    }
    this.from = null; if (avg > GOOD) { this.good = 0; return false; }
    this.good += WINDOW * avg / 1000; if (this.good < this.rest || this.scale >= 1 || (this.gpu !== null && this.gpu * ((this.scale + 0.1) / this.scale) ** 2 > 14)) return false; this.good = 0; this.raised = this.time; return this.to(Math.min(1, this.scale + 0.1));
  }
  to(s) { if (Math.abs(s - this.scale) < 0.005) return false; this.scale = s; this.skip = true; return true; }
}
// How long the graphics chip works on a frame: timed now and then (the answer comes some frames later), evened out in `ms`.
export class ChipClock {
  constructor(gl) { this.gl = gl; this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.ms = null; this.n = 0; this.q = null; this.open = false; }
  begin() {
    const { gl, ext } = this; if (!ext) return; if (this.q) { if (!gl.getQueryParameter(this.q, gl.QUERY_RESULT_AVAILABLE)) return; const v = gl.getQueryParameter(this.q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(this.q); this.q = null; if (!gl.getParameter(ext.GPU_DISJOINT_EXT) && v > 0 && v < 500) this.ms = this.ms === null ? v : this.ms + (v - this.ms) * 0.3; }
    if (++this.n % 4) return; this.q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, this.q); this.open = true;
  }
  end() { if (!this.open) return; this.open = false; this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); }
}
