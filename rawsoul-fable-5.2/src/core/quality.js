// ---------------------------------------------------------------------------
// Quality tiers. Desktop starts on "high"; touch devices on "low". The main
// loop watches the frame time for the first seconds in the store and steps
// down a tier if the machine cannot hold it.  Force one with ?q=low|medium|high
// ---------------------------------------------------------------------------
const TIERS = {
  high: { name: 'high', pixelRatio: 1.5, msaa: 4, ao: true, floorRefl: 0.5, shadow: 2048, mirror: 1024, rain: 1400, dust: 900 },
  medium: { name: 'medium', pixelRatio: 1.25, msaa: 2, ao: false, floorRefl: 0.4, shadow: 1024, mirror: 768, rain: 900, dust: 600 },
  low: { name: 'low', pixelRatio: 1, msaa: 0, ao: false, floorRefl: 0, shadow: 1024, mirror: 512, rain: 500, dust: 300 },
};

export function pickQuality(isTouch) {
  const forced = new URLSearchParams(location.search).get('q');
  const tier = TIERS[forced] ?? (isTouch ? TIERS.low : TIERS.high);
  return { ...tier, forced: !!TIERS[forced], pixelRatio: Math.min(window.devicePixelRatio || 1, tier.pixelRatio) };
}

/** The tier below `q`, or null if already at the bottom. */
export function stepDown(q) {
  if (q.name === 'high') return { ...TIERS.medium, pixelRatio: Math.min(window.devicePixelRatio || 1, TIERS.medium.pixelRatio) };
  if (q.name === 'medium') return { ...TIERS.low, pixelRatio: 1 };
  return null;
}
