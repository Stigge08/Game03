// A less sharp picture without a stop. Changing the canvas's size makes the browser wait until the graphics chip has drawn
// everything that is queued, 70 to 100 ms when it is overloaded, and only then is a less sharp picture wanted. So the
// canvas keeps its size: the picture is drawn into its lower left part, and the page stretches that part over the screen.
export class Part {
  constructor(renderer) {
    this.canvas = renderer.domElement; this.sx = this.sy = 1; const set = renderer.setViewport, get = renderer.getViewport;
    // (everyone goes on asking for a place on the whole picture; what is drawn into textures has its own size, and is not touched)
    renderer.setViewport = (x, y, w, h) => { if (x.isVector4) { y = x.y; w = x.z; h = x.w; x = x.x; } this.last = [x, y, w, h]; set.call(renderer, x * this.sx, y * this.sy, w * this.sx, h * this.sy); };
    renderer.getViewport = (to) => (this.last ? to.set(...this.last) : get.call(renderer, to)); this.renderer = renderer;
  }
  // scale: 1 all of it. width, height: of the page. To be called again whenever the canvas itself has got another size
  set(scale, width, height) {
    const { canvas } = this, of = (n) => Math.max(1, Math.round(n * scale)) / n; this.sx = of(canvas.width); this.sy = of(canvas.height);   // (whole points, or the last row would show what is beside the picture)
    this.renderer.setViewport(0, 0, width, height); canvas.style.transformOrigin = '0 100%'; canvas.style.transform = scale < 1 ? `scale(${1 / this.sx}, ${1 / this.sy})` : '';
  }
}
