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
