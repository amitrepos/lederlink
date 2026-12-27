/** How the home page turns scrolling, swiping and keys into slide changes [W2]. */
const SCROLL_NEEDED = 65;
const SWIPE_NEEDED = 45;
const PAUSE_MS = 1000;

export type Point = { x: number; y: number };
export type ScrollState = { distance: number; changedAt: number };
export type Step = -1 | 0 | 1;

/** After a change, scrolling is ignored for a second, so one flick moves one slide. */
export function scroll(
  state: ScrollState,
  delta: number,
  now: number,
): { state: ScrollState; step: Step } {
  if (now - state.changedAt < PAUSE_MS) return { state, step: 0 };
  const turnedAround = Math.sign(delta) !== Math.sign(state.distance);
  const distance = (turnedAround ? 0 : state.distance) + delta;
  if (Math.abs(distance) < SCROLL_NEEDED) return { state: { ...state, distance }, step: 0 };
  return { state: { distance: 0, changedAt: now }, step: distance > 0 ? 1 : -1 };
}

/** Wheels report pixels, lines or pages, depending on the browser and mouse. */
export function wheelPixels(delta: number, mode: number, pageHeight: number): number {
  if (mode === 1) return delta * 16;
  return mode === 2 ? delta * pageHeight : delta;
}

/** Swiping left or up shows the next slide. */
export function swipe(from: Point, to: Point, sidewaysOnly = false): Step {
  const x = from.x - to.x;
  const y = from.y - to.y;
  const distance = Math.abs(x) > Math.abs(y) ? x : sidewaysOnly ? 0 : y;
  if (Math.abs(distance) <= SWIPE_NEEDED) return 0;
  return distance > 0 ? 1 : -1;
}

export function keyTarget(key: string, current: number, count: number): number | undefined {
  if (['ArrowDown', 'ArrowRight', 'PageDown'].includes(key)) return current + 1;
  if (['ArrowUp', 'ArrowLeft', 'PageUp'].includes(key)) return current - 1;
  if (key === 'Home') return 0;
  return key === 'End' ? count - 1 : undefined;
}

export const clampSlide = (slide: number, count: number) => Math.max(0, Math.min(count - 1, slide));
