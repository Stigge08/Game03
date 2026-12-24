// Choose once per page. A controller or a rotation must not change the graphics profile.
export function mobileProfile(nav, coarse) {
  if (!nav.maxTouchPoints || !(nav.userAgentData?.mobile || /Android|iPhone|iPad|iPod/.test(nav.userAgent) ||
      (coarse && nav.platform === 'MacIntel' && nav.maxTouchPoints > 1))) return null;
  const limited = nav.deviceMemory <= 4 || nav.hardwareConcurrency <= 4;
  return { pixels: limited ? 650000 : 920000, level: 2 };
}

// Applied after choose() resets every setting. Manual presets keep their advertised values.
export function mobileQuality(q, level) {
  if (level !== 2) return;
  q.shadows = [512, 22];
  q.soldiers = 3;
  q.trees = 2.6;
  q.grass = 2.8;
}
