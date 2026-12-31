// By this the server knows a player again who comes back to the same battle, and gives him his side and score. Made once and kept in this
// browser. It goes to the server alone, and is never shown or written down anywhere
export function secret(store = globalThis.localStorage, key = 'game03.player') {
  try { let k = store.getItem(key); if (!/^[0-9a-f]{32}$/.test(k || '')) { k = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''); store.setItem(key, k); } return k; } catch { return ''; }
}
