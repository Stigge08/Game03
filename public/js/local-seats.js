export function controllers() {
  return Array.from(navigator.getGamepads?.() || []).filter(p => p?.connected && p.mapping === 'standard');
}

export function localMode(pads) {
  return pads.length >= 2 ? 'pads' : pads.length ? 'keyboard' : null;
}

export function guestName(name) {
  return (name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 16) || 'Soldier') + '-Guest';
}

export function splitButton(button, active, available) {
  const title = active ? 'Stop 2-player splitscreen' : 'Activate 2-player splitscreen';
  const disabled = !active && !available;
  if (button.textContent !== title) button.textContent = title;
  if (button.disabled !== disabled) button.disabled = disabled;
  const hint = disabled ? 'Connect a controller and press a button' : '';
  if (button.title !== hint) button.title = hint;
  if (button.nextElementSibling.hidden !== !disabled) button.nextElementSibling.hidden = !disabled;
}

// Keep connected seats reserved even if a returning pad gets a new index.
export function assignSeats(indices, pads, twoPads) {
  const seats = indices.map(index => pads.find(p => p.index === index));
  for (let i = twoPads ? 0 : 1; i < 2; i++) {
    seats[i] ??= pads.find(p => !seats.includes(p));
    if (seats[i]) indices[i] = seats[i].index;
  }
  return seats;
}
