// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Seen } from '@/components/portal/seen';

afterEach(cleanup);

it('stays with the fields it was opened with, until they are built again', () => {
  const { container, rerender } = render(<Seen key={1} value="old" />);
  const value = () => container.querySelector('input')!.value;
  rerender(<Seen key={1} value="new" />);
  expect(value()).toBe('old');
  rerender(<Seen key={2} value="new" />);
  expect(value()).toBe('new');
});
