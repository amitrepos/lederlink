import { describe, expect, it } from 'vitest';
import { clampSlide, keyTarget, scroll, swipe, wheelPixels } from '@/domain/slides';

describe('home page slides [W2]', () => {
  const start = { distance: 0, changedAt: -Infinity };

  it('changes after 65 pixels, not before', () => {
    expect(scroll(start, 64, 0)).toEqual({
      state: { distance: 64, changedAt: -Infinity },
      step: 0,
    });
    expect(scroll(start, 65, 5)).toEqual({ state: { distance: 0, changedAt: 5 }, step: 1 });
    expect(scroll(start, -65, 5)).toEqual({ state: { distance: 0, changedAt: 5 }, step: -1 });
  });

  it('adds up small movements in one direction', () => {
    const { state } = scroll(start, 40, 0);
    expect(scroll(state, 25, 1).step).toBe(1);
  });

  it('starts again when the direction changes', () => {
    const { state } = scroll(start, 60, 0);
    expect(scroll(state, -30, 1)).toMatchObject({ state: { distance: -30 }, step: 0 });
  });

  it('ignores scrolling for one second after a change', () => {
    const { state } = scroll(start, 100, 0);
    expect(scroll(state, 500, 999)).toEqual({ state, step: 0 });
    expect(scroll(state, 500, 1000).step).toBe(1);
  });

  it('understands pixels, lines and pages', () => {
    expect([wheelPixels(3, 0, 800), wheelPixels(3, 1, 800), wheelPixels(3, 2, 800)]).toEqual([
      3, 48, 2400,
    ]);
  });

  it.each([
    ['up', { x: 0, y: -46 }, 1],
    ['down', { x: 0, y: 46 }, -1],
    ['left', { x: -46, y: 10 }, 1],
    ['right', { x: 46, y: -10 }, -1],
    ['too short', { x: 45, y: -45 }, 0],
  ])('swipe %s', (_, to, step) => {
    expect(swipe({ x: 0, y: 0 }, to)).toBe(step);
  });

  it('leaves up and down to the page when asked', () => {
    expect(swipe({ x: 0, y: 0 }, { x: 40, y: -300 }, true)).toBe(0);
    expect(swipe({ x: 0, y: 0 }, { x: -100, y: 60 }, true)).toBe(1);
  });

  it('measures a swipe from where it started', () => {
    expect(swipe({ x: 100, y: 500 }, { x: 100, y: 400 })).toBe(1);
    expect(swipe({ x: 300, y: 500 }, { x: 200, y: 500 })).toBe(1);
  });

  it('understands the keys', () => {
    for (const key of ['ArrowDown', 'ArrowRight', 'PageDown']) expect(keyTarget(key, 2, 5)).toBe(3);
    for (const key of ['ArrowUp', 'ArrowLeft', 'PageUp']) expect(keyTarget(key, 2, 5)).toBe(1);
    expect(keyTarget('Home', 2, 5)).toBe(0);
    expect(keyTarget('End', 2, 5)).toBe(4);
    expect(keyTarget('a', 2, 5)).toBeUndefined();
  });

  it('stays between the first and last slide', () => {
    expect([clampSlide(-1, 5), clampSlide(3, 5), clampSlide(5, 5)]).toEqual([0, 3, 4]);
  });
});
