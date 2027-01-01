import { KINDS, hourAt, weatherAt } from './weather.js';

export const WEATHER = ['', ...Object.keys(KINDS)];
export const COMMAND = { OPTIONS: 0, REQUEST: 1, TRANSFER: 2, PROPOSE: 3, VOTE: 4, CANCEL: 5 };
export const CAPACITIES = [4, 8, 16, 32];
export const LIMIT = CAPACITIES.at(-1);
export const AUTO_TIME = 65535;
export const ENV_FADE = 8;
export const ENV_FIELDS = [...Object.keys(KINDS.clear), 'wet', 'lying', 'hour'];

export function matchWeatherAt(seconds, state, preview = {}) {
  const minute = state?.minute ?? AUTO_TIME;
  const target = weatherAt(seconds, WEATHER[state?.weather] || preview.kind, state?.sky);
  const clock = (t) => hourAt(t, state?.day, state?.lag);
  target.hour = minute === AUTO_TIME ? preview.hour ?? clock(seconds) : minute / 60;
  if (!state?.from || seconds >= state.at + ENV_FADE) return target;

  const progress = Math.max(0, (seconds - state.at) / ENV_FADE);
  const fraction = progress * progress * (3 - 2 * progress);
  const { from } = state;
  // Pick a direction once. The automatic clock can move during the fade.
  const startHour = minute === AUTO_TIME ? preview.hour ?? clock(state.at) : target.hour;
  const shift = (startHour - from.hour + 36) % 24 - 12 + (target.hour - startHour + 36) % 24 - 12;
  for (const field of ENV_FIELDS) {
    if (field !== 'hour') target[field] = from[field] + (target[field] - from[field]) * fraction;
  }
  target.hour = (from.hour + shift * fraction + 24) % 24;
  return target;
}
