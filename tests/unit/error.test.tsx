// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import ErrorPage from '@/app/(site)/error';

it('a failed page hides the technical reason and can be tried again', () => {
  const reset = vi.fn();
  render(<ErrorPage error={new Error('secret detail')} reset={reset} />);
  expect(document.body.textContent).not.toContain('secret detail');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(reset).toHaveBeenCalledOnce();
});
