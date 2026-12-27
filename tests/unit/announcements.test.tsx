// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ActionForm } from '@/components/portal/action-form';
import { Announcements } from '@/components/portal/announcements';

afterEach(cleanup);
const show = (result: object) => {
  const action = vi.fn(async () => result);
  render(
    <Announcements>
      <ActionForm action={action} button="Verify" />
    </Announcements>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
  return { line: screen.getAllByRole('status')[0]!, action };
};

it('keeps a success on screen after its entry disappears, and moves the keyboard there', async () => {
  const { line } = show({ done: 'Verified' });
  await waitFor(() => expect(line.textContent).toBe('Verified'));
  expect(document.activeElement).toBe(line);
});

it.each([{ error: 'Too late' }, {}])('says nothing after %j', async (result) => {
  const { line, action } = show(result);
  await waitFor(() => expect(action).toHaveBeenCalled());
  await waitFor(() => expect(screen.getByRole('button', { name: 'Verify' })).toBeDefined());
  expect(line.textContent).toBe('');
  expect(document.activeElement).not.toBe(line);
});
