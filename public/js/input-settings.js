export const INPUT_MODES = [
  { device: 'kbm', label: 'Keyboard and mouse', aim: 'Hold', sprint: 'Hold' },
  { device: 'pad', label: 'Gamepad', aim: 'Hold', sprint: 'Toggle' },
  { device: 'touch', label: 'Touch', aim: 'Toggle', sprint: 'Hold' },
];

export const preferenceKey = (device, action) => `game03.input.${device}.${action}`;
export function preferences() {
  return Object.fromEntries(INPUT_MODES.map(({ device, aim, sprint }) => [device, {
    aim: localStorage.getItem(preferenceKey(device, 'aim')) === 'Toggle' ||
      (localStorage.getItem(preferenceKey(device, 'aim')) !== 'Hold' && aim === 'Toggle'),
    sprint: localStorage.getItem(preferenceKey(device, 'sprint')) === 'Toggle' ||
      (localStorage.getItem(preferenceKey(device, 'sprint')) !== 'Hold' && sprint === 'Toggle'),
  }]));
}

// The aim help of a gamepad (aimhelp.js), for either player in split screen.
// slow: the share taken off the stick's speed; follow: the share of the enemy's movement across the view that is taken along
export const STEPS = [{ name: 'Off', slow: 0, follow: 0 }, { name: 'Light', slow: 0.35, follow: 0.3 }, { name: 'Normal', slow: 0.6, follow: 0.6 }], NORMAL = 2;
const KEY = 'game03.aimhelp', keyOf = (guest) => (guest ? `${KEY}.guest` : KEY);
export function helpStep(guest = false) { try { const k = STEPS.findIndex((s) => s.name === localStorage.getItem(keyOf(guest))); return k < 0 ? NORMAL : k; } catch { return NORMAL; } }
export function keepHelp(step, guest = false) { try { localStorage.setItem(keyOf(guest), STEPS[step].name); } catch { /* (it holds until the page is closed) */ } }

