// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Carousel } from '@/components/home/carousel';
import { PANELS } from '@/components/home/panels';
import { openDialogs } from './dialog';

let now = 0;
beforeEach(() => {
  openDialogs();
  now = 10_000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  render(
    <Carousel
      photos={PANELS.map(({ photo }) => (
        <i key={photo} />
      ))}
    />,
  );
});
afterEach(cleanup);

const stage = () => screen.getByRole('region', { name: 'What Lederlink does' });
const heading = () => screen.getByRole('heading', { name: /\.$/ }).textContent;
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const wheel = (init: WheelEventInit) => {
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });
  act(() => void stage().dispatchEvent(event));
  return event.defaultPrevented;
};

describe('home page [W2]', () => {
  it('starts with product development and announces the slide', () => {
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Product development.');
    expect(screen.getByText('Slide 1 of 5: Product development')).toBeTruthy();
    expect(button('Previous slide').disabled).toBe(true);
  });

  it('has the five agreed panels in order', () => {
    expect(PANELS.map(({ title }) => title.join(' '))).toEqual([
      'Product development',
      'Strategic sourcing',
      'Sourcing traceability',
      'Production excellence',
      'Responsible sourcing',
    ]);
  });

  it('shows text and photo of the same slide, and hides the others from screen readers', () => {
    fireEvent.click(button('Strategic sourcing'));
    expect(heading()).toBe('Strategic sourcing.');
    const shown = document.querySelectorAll('.shown');
    expect(shown).toHaveLength(2);
    expect(document.querySelectorAll('.photo')[1]!.className).toContain('shown');
    expect(document.querySelectorAll('.leaving')).toHaveLength(2);
    expect(document.querySelectorAll('.slide[aria-hidden="true"]')).toHaveLength(4);
    expect(button('Strategic sourcing').getAttribute('aria-current')).toBe('true');
  });

  it('moves with the arrows and stops at both ends', () => {
    for (let i = 0; i < 4; i++) fireEvent.click(button('Next slide'));
    expect(heading()).toBe('Responsible sourcing.');
    expect(button('Next slide').disabled).toBe(true);
    fireEvent.click(button('Previous slide'));
    expect(heading()).toBe('Production excellence.');
  });

  it('goes back to the start from the last slide', () => {
    fireEvent.click(button('Scroll to explore'));
    expect(heading()).toBe('Strategic sourcing.');
    fireEvent.click(button('Responsible sourcing'));
    fireEvent.click(button('Back to start'));
    expect(heading()).toBe('Product development.');
  });

  it('moves one slide per scroll and keeps the page still', () => {
    expect(wheel({ deltaY: 100 })).toBe(true);
    expect(heading()).toBe('Strategic sourcing.');
    now += 500;
    wheel({ deltaY: 100 });
    expect(heading()).toBe('Strategic sourcing.');
    now += 500;
    wheel({ deltaY: 5, deltaMode: 1 });
    expect(heading()).toBe('Sourcing traceability.');
  });

  it('lets people zoom with ctrl and the wheel', () => {
    expect(wheel({ deltaY: 100, ctrlKey: true })).toBe(false);
    expect(heading()).toBe('Product development.');
  });

  it('moves with the keyboard, but leaves shortcuts and other keys alone', () => {
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(heading()).toBe('Strategic sourcing.');
    fireEvent.keyDown(window, { key: 'End' });
    expect(heading()).toBe('Responsible sourcing.');
    for (const init of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      expect(fireEvent.keyDown(window, { key: 'ArrowLeft', ...init })).toBe(true);
    }
    expect(fireEvent.keyDown(window, { key: 'a' })).toBe(true);
    expect(heading()).toBe('Responsible sourcing.');
  });

  it('moves with a swipe', () => {
    fireEvent.touchStart(stage(), { touches: [{ clientX: 200, clientY: 500 }] });
    fireEvent.touchEnd(stage(), { changedTouches: [{ clientX: 200, clientY: 400 }] });
    expect(heading()).toBe('Strategic sourcing.');
  });

  it('ignores two fingers, which zoom', () => {
    const [one, two] = [
      { clientX: 200, clientY: 500 },
      { clientX: 200, clientY: 100 },
    ];
    fireEvent.touchStart(stage(), { touches: [one] });
    fireEvent.touchStart(stage(), { touches: [one, two] });
    fireEvent.touchEnd(stage(), { changedTouches: [two] });
    fireEvent.touchEnd(stage(), { changedTouches: [one] });
    expect(heading()).toBe('Product development.');
  });

  it('scrolls normally when the page does not fit the screen [W5]', () => {
    const height = vi.spyOn(stage(), 'offsetHeight', 'get');
    height.mockReturnValue(window.innerHeight + 2);
    expect(wheel({ deltaY: 100 })).toBe(false);
    expect(fireEvent.keyDown(window, { key: 'ArrowDown' })).toBe(true);
    fireEvent.touchStart(stage(), { touches: [{ clientX: 200, clientY: 500 }] });
    fireEvent.touchEnd(stage(), { changedTouches: [{ clientX: 200, clientY: 400 }] });
    expect(heading()).toBe('Product development.');
    fireEvent.touchStart(stage(), { touches: [{ clientX: 300, clientY: 500 }] });
    fireEvent.touchEnd(stage(), { changedTouches: [{ clientX: 100, clientY: 480 }] });
    expect(heading()).toBe('Strategic sourcing.');
    fireEvent.click(button('Previous slide'));
    height.mockReturnValue(window.innerHeight + 1);
    expect(wheel({ deltaY: 100 })).toBe(true);
    expect(heading()).toBe('Strategic sourcing.');
  });

  it('stops listening when the visitor leaves the page', () => {
    const element = stage();
    cleanup();
    const event = new WheelEvent('wheel', { cancelable: true, deltaY: 100 });
    element.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(fireEvent.keyDown(window, { key: 'ArrowDown' })).toBe(true);
  });
});

describe('details of a panel', () => {
  const open = () => {
    fireEvent.click(button(/^More about/));
    return screen.getByRole('dialog');
  };

  it('shows the full text and moves on to the next panel', () => {
    const dialog = open();
    for (const text of PANELS[0]!.details) expect(within(dialog).getByText(text)).toBeTruthy();
    expect(within(dialog).queryByRole('link')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: /Next: Strategic sourcing/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: /Next: Sourcing traceability/ }));
    expect(within(dialog).getByRole('link', { name: 'About Lederlink Connect' })).toBeTruthy();
  });

  it('moves the focus to the new title, also on the last panel', () => {
    fireEvent.click(button('Production excellence'));
    const dialog = open();
    fireEvent.click(within(dialog).getByRole('button', { name: /^Next/ }));
    expect(document.activeElement).toBe(within(dialog).getByRole('heading'));
    expect(document.activeElement!.textContent).toBe('Responsible sourcing.');
  });

  it('has a button that names the current panel', () => {
    expect(button('More about product development')).toBeTruthy();
    fireEvent.click(button('Next slide'));
    expect(button('More about strategic sourcing')).toBeTruthy();
  });

  it('has no next panel at the end', () => {
    fireEvent.click(button('Responsible sourcing'));
    expect(within(open()).queryByRole('button', { name: /^Next/ })).toBeNull();
  });

  it('keeps slides still while it is open', () => {
    const dialog = open();
    expect(wheel({ deltaY: 100 })).toBe(false);
    expect(fireEvent.keyDown(window, { key: 'ArrowDown' })).toBe(true);
    fireEvent.touchStart(dialog, { touches: [{ clientX: 0, clientY: 500 }] });
    fireEvent.touchEnd(dialog, { changedTouches: [{ clientX: 0, clientY: 100 }] });
    expect(screen.getByText('Slide 1 of 5: Product development')).toBeTruthy();
  });

  it('closes with the button or a click outside, but not a click inside', () => {
    const dialog = open() as HTMLDialogElement;
    fireEvent.click(within(dialog).getByRole('heading'));
    expect(dialog.open).toBe(true);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(dialog.open).toBe(false);
    open();
    fireEvent.click(dialog);
    expect(dialog.open).toBe(false);
  });
});

describe('menu [W1]', () => {
  it('lists every page and closes when one is chosen', () => {
    expect(button('Open menu').getAttribute('aria-haspopup')).toBe('dialog');
    fireEvent.click(button('Open menu'));
    const menu = screen.getByRole<HTMLDialogElement>('dialog', { name: 'Menu' });
    const links = within(menu).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/',
      '/about',
      '/products',
      '/economics',
      '/approach',
      '/connect',
      '/contact',
      '/legal/notice',
      '/legal/privacy',
      '/legal/cookies',
      '/legal/terms',
    ]);
    links[1]!.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(links[1]!);
    expect(menu.open).toBe(false);
  });
});
