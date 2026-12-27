// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PrintButton } from '@/components/portal/print-button';

it('opens the print window, which can also save as PDF [E2]', () => {
  const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
  render(<PrintButton />);
  fireEvent.click(screen.getByRole('button', { name: 'Print or save as PDF' }));
  expect(print).toHaveBeenCalledOnce();
});
