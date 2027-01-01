// The hour and the weather, worked out from the match's own clock (seconds since the server started) and nothing else,
// so every player sees the same without a message being sent. For the look and the sound only: a soldier's movement
// (sim.js) must not read it, since two computers may round it differently.
const RISE = 5.5, SET = 20.5, START = 9, LIGHT = 0.7;   // the hours the sun rises and sets, and the hour a match begins; how much of a day and night is day
export const DAYS = [24, 48, 96], DAY = DAYS[0];   // minutes of play for a day and a night: what the commander may choose, and what it is otherwise
const SPELL = 4 * 60, CHANGE = 70;   // how long a kind of weather lasts, and takes to become the next

// cloud: how much of the sky; rain 0..1; haze: how thick, 1 as on a fair day; wind: 0 still, 1 a gale; storm: lightning; snow 0..1
export const KINDS = {
  clear:    { cloud: 0.16, rain: 0,    haze: 0.8, wind: 0.22, storm: 0,    snow: 0 },
  fair:     { cloud: 0.42, rain: 0,    haze: 1,   wind: 0.35, storm: 0,    snow: 0 },
  cloudy:   { cloud: 0.68, rain: 0,    haze: 1.5, wind: 0.5,  storm: 0,    snow: 0 },
  overcast: { cloud: 0.95, rain: 0,    haze: 2.2, wind: 0.3,  storm: 0,    snow: 0 },
  mist:     { cloud: 0.5,  rain: 0,    haze: 6,   wind: 0.08, storm: 0,    snow: 0 },
  gale:     { cloud: 0.6,  rain: 0,    haze: 1.3, wind: 1,    storm: 0,    snow: 0 },
  drizzle:  { cloud: 0.85, rain: 0.22, haze: 3.6, wind: 0.2,  storm: 0,    snow: 0 },
  rain:     { cloud: 0.88, rain: 0.6,  haze: 2.3, wind: 0.6,  storm: 0,    snow: 0 },
  thunder:  { cloud: 0.82, rain: 0.12, haze: 1.8, wind: 0.55, storm: 0.6,  snow: 0 },
  storm:    { cloud: 1,    rain: 1,    haze: 2.3, wind: 1,    storm: 1,    snow: 0 },
  snow:     { cloud: 0.86, rain: 0,    haze: 3.2, wind: 0.22, storm: 0,    snow: 0.7 },
  blizzard: { cloud: 1,    rain: 0,    haze: 11,  wind: 1,    storm: 0,    snow: 1 },
};
const AFTER = {   // what may follow what
  clear: ['fair', 'gale', 'mist'], fair: ['cloudy', 'gale', 'clear', 'cloudy'], cloudy: ['rain', 'thunder', 'snow', 'overcast', 'fair'], overcast: ['drizzle', 'snow', 'rain'], mist: ['fair', 'overcast', 'clear'], gale: ['cloudy', 'thunder', 'fair'],
  drizzle: ['rain', 'mist', 'cloudy'], rain: ['storm', 'fair', 'drizzle'], thunder: ['storm', 'rain'], storm: ['rain', 'fair', 'mist'], snow: ['blizzard', 'fair', 'overcast'], blizzard: ['snow', 'clear'],
};
export const hash = (n) => { n = Math.imul(n ^ (n >>> 16), 0x45d9f3b) >>> 0; n = Math.imul(n ^ (n >>> 16), 0x45d9f3b) >>> 0; return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// how far into its day and night the clock is, 0 to 1 from one sunrise to the next. minutes: how long both take; lag: seconds put on the clock (lagFor)
const into = (t, minutes, lag) => { const k = (t + lag) / (minutes * 60) + (START - RISE) / (SET - RISE) * LIGHT; return k - Math.floor(k); };
export function hourAt(t, minutes = DAY, lag = 0) { const k = into(t, minutes, lag); return k < LIGHT ? RISE + k / LIGHT * (SET - RISE) : (SET + (k - LIGHT) / (1 - LIGHT) * (24 - SET + RISE)) % 24; }
// the lag with which days of `next` minutes go on from the very hour it is at t
export const lagFor = (t, minutes, lag, next) => { const k = into(t, minutes, lag) - into(t, next, 0); return (k - Math.floor(k)) * next * 60; };
const chain = ['fair'];   // (each spell's kind follows from the one before)
export function spell(i) { i = Math.max(0, i); while (chain.length <= i) { const n = chain.length, o = AFTER[chain[n - 1]]; chain.push(o[Math.floor(hash(n * 7919 + 5) * o.length)]); } return chain[i]; }
export function kindAt(t) {
  const i = Math.max(0, Math.floor(t / SPELL)), k = smooth(SPELL - CHANGE, SPELL, t - i * SPELL), a = KINDS[spell(i)], b = KINDS[spell(i + 1)], o = {}; for (const q in a) o[q] = a[q] + (b[q] - a[q]) * k;
  o.rain *= smooth(0.6, 0.8, o.cloud); o.snow *= smooth(0.6, 0.8, o.cloud); return o;   // (no rain before the clouds have come)
}
// everything at once: the weather, the hour, how wet the ground is (it dries slowly) and how much snow lies on it
export function weatherAt(t, kind) {
  const fixed = KINDS[kind];
  if (fixed) return { ...fixed, hour: hourAt(t), wet: Math.min(1, fixed.rain * 2.2), lying: Math.min(1, fixed.snow * 1.5) };
  const o = kindAt(t); o.wet = 0; for (let i = 0; i < 8; i++) { const s = t - i * 15; if (s >= 0) o.wet = Math.max(o.wet, Math.min(1, kindAt(s).rain * 2.2) * (1 - i / 8)); }
  o.lying = 0; for (let i = 0; i < 16; i++) { const s = t - i * 20; if (s >= 0) o.lying = Math.max(o.lying, smooth(0.1, 0.7, kindAt(s).snow) * (1 - Math.max(0, i - 6) / 10)); } o.wet = Math.max(o.wet, o.lying * (1 - o.lying) * 2.4);   // (snow stays longer, and leaves the ground wet)
  o.hour = hourAt(t); return o;
}
// the same weather where it is never cold (meta.look 'tropical'): what falls as snow elsewhere is rain there
export function warmed(w) { return { ...w, rain: Math.max(w.rain, w.snow * 0.7), wet: Math.max(w.wet, w.lying, Math.min(1, w.snow * 1.5)), haze: Math.min(w.haze, 6), snow: 0, lying: 0 }; }
export const weatherOn = (map, w) => map?.meta.look === 'tropical' ? warmed(w) : w;
// towards the sun, and towards the moon, which crosses the sky while the sun is down. Below the ground: y under 0.
const arc = (a, s) => { const y = Math.sin(a) * 0.85, x = Math.cos(a), z = Math.sin(a) * s + 0.12, l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
export function sunAt(hour) { return arc((hour - RISE) / (SET - RISE) * Math.PI, 0.62); }
export function moonAt(hour) { return arc((((hour - SET) % 24 + 24) % 24) / (24 - SET + RISE) * Math.PI, -0.55); }

// ---- what happens far away, also from the clock: the same guns and planes for everyone ----
// every: seconds between chances; chance: how many of them come to something. Calls f(id, when it began) for those that
// began within the last `lasts` seconds. salt: which kind
export function recent(t, every, chance, lasts, salt, f) {
  for (let i = Math.floor((t - lasts) / every) - 1; i <= t / every; i++) { if (i < 0) continue; const id = i * 31 + salt * 100003, at = (i + hash(id) * 0.9) * every; if (at <= t && at > t - lasts && hash(id + 1) < chance) f(id, at); }
}
