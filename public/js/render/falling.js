// A post or trunk pivots about its foot, then bounces and settles.
export function advanceFall(f, dt) {
  let impact = false;
  for (let n = Math.max(1, Math.ceil(dt * 120)), h = dt / n; n > 0 && !f.still; n--) {
    f.v += (16 / f.tall * Math.sin(f.a) - f.v * Math.abs(f.v) * .12) * h;
    f.a += f.v * h;
    if (f.a < f.end) continue;
    f.a = f.end;
    if (!f.landed) impact = f.landed = true;
    if (f.v < .25) f.still = true;
    else f.v *= -.22;
  }
  return impact;
}
