/**
 * Lighter graphics for devices short on memory, such as a Fire TV. The TV app (firetv/) adds
 * "EpicRacerTV/" to the browser's name, which turns it on; ?lite=1 turns it on anywhere and
 * ?lite=0 turns it off. Light means: fixed low quality (no glow, no roadside grass), no shadows,
 * a half-size farm ground texture, and a new scene shown a batch per frame (render/warmup.ts).
 * Computers keep full graphics.
 */
const params = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
const tvApp = typeof navigator !== 'undefined' && /EpicRacerTV\//.test(navigator.userAgent);

export const LITE = params.get('lite') === '1' || (params.get('lite') !== '0' && tvApp);

/** Fixed low quality: ?quality=low, or light graphics unless ?quality=high asks for more. */
export const LOW_QUALITY =
  params.get('quality') === 'low' || (LITE && params.get('quality') !== 'high');
