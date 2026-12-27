// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActionForm } from '@/components/portal/action-form';
import { PortalNav } from '@/components/portal/portal-nav';
import { UserFields } from '@/components/portal/user-fields';
import type { FormAction, FormState } from '@/domain/form';

vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/portal/users/7',
}));
afterEach(cleanup);

const field = () => screen.getByLabelText<HTMLInputElement>('Name');
const show = (action: FormAction, clear?: boolean) =>
  render(
    <ActionForm action={action} button="Save" clear={clear}>
      <label>
        Name
        <input name="name" />
      </label>
    </ActionForm>,
  );
const send = (value: string) => {
  fireEvent.change(field(), { target: { value } });
  fireEvent.click(screen.getByRole('button'));
};

describe('form', () => {
  it('sends the fields, shows the error and keeps what was typed', async () => {
    const action = vi.fn<FormAction>().mockResolvedValue({ error: 'Too short' });
    show(action, true);
    send('Kim');
    expect(await screen.findByText('Too short')).toBeTruthy();
    expect(action.mock.calls[0]![1].get('name')).toBe('Kim');
    expect(field().value).toBe('Kim');
  });

  it('says that files are too large, instead of a lost connection', async () => {
    const action = vi.fn<FormAction>().mockResolvedValue({ done: 'Saved' });
    show(action);
    const attached = vi.spyOn(FormData.prototype, 'values');
    const attach = (size: number) =>
      attached.mockImplementation(() =>
        ['text', new File([new Uint8Array(size)], 'a.pdf')].values(),
      );
    attach(30 * 1024 * 1024 + 1);
    send('Kim');
    expect(await screen.findByText(/too large. Send at most 30 MB together/)).toBeTruthy();
    expect(action).not.toHaveBeenCalled();
    attach(30 * 1024 * 1024);
    send('Kim');
    expect(await screen.findByText('Saved')).toBeTruthy();
    attached.mockRestore();
  });

  it('cannot be sent twice while it is working', async () => {
    const work = Promise.withResolvers<FormState>();
    const action = vi.fn<FormAction>(() => work.promise);
    show(action);
    send('Kim');
    const button = await screen.findByRole<HTMLButtonElement>('button', { name: 'One moment' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(button);
    work.resolve({ done: 'Saved' });
    expect(await screen.findByText('Saved')).toBeTruthy();
    expect(field().value, 'an edit form keeps its values').toBe('Kim');
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Save' }).getAttribute('aria-disabled'),
    ).toBe('false');
    expect(action).toHaveBeenCalledOnce();
  });

  it('is empty again after adding something', async () => {
    show(async () => ({ done: 'Added' }), true);
    send('Kim');
    await screen.findByText('Added');
    await waitFor(() => expect(field().value).toBe(''));
  });

  it('keeps the text when the connection drops', async () => {
    show(vi.fn<FormAction>().mockRejectedValue(new TypeError('Failed to fetch')));
    send('Kim');
    expect(await screen.findByText(/Check your connection and try again/)).toBeTruthy();
    expect(field().value).toBe('Kim');
  });

  it('keeps the text of a second entry that fails after a first success', async () => {
    const action = vi.fn<FormAction>().mockResolvedValueOnce({ done: 'Added' });
    action.mockResolvedValueOnce({ error: 'Too short' });
    action.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    show(action, true);
    send('Kim');
    await waitFor(() => expect(field().value).toBe(''));
    send('Lee');
    await screen.findByText('Too short');
    expect(field().value).toBe('Lee');
    fireEvent.click(screen.getByRole('button'));
    await screen.findByText(/Check your connection/);
    expect(field().value).toBe('Lee');
  });

  it.each([true, false])('a link stays after a failed next entry: %s', async (adding) => {
    const action = vi.fn<FormAction>().mockResolvedValueOnce({ done: 'Kim was added', link: 'x' });
    action.mockResolvedValueOnce({ error: 'Too short' });
    action.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    action.mockResolvedValueOnce({ done: 'Lee was added', link: 'y' });
    show(action, adding);
    const link = () => screen.queryByLabelText<HTMLInputElement>(/Copy this link now/)?.value;
    send('Kim');
    await screen.findByText('Kim was added');
    for (const problem of ['Too short', /Check your connection/]) {
      send('Lee');
      await screen.findByText(problem);
      expect(link()).toBe(adding ? 'x' : undefined);
      expect(screen.queryByText('Kim was added') !== null).toBe(adding);
    }
    send('Lee');
    await screen.findByText('Lee was added');
    expect(link()).toBe('y');
    expect(screen.queryByText(/Check your connection/)).toBeNull();
  });

  it('starts all lists again after adding a user, so the type matches the company', async () => {
    const action = vi.fn<FormAction>().mockResolvedValue({ done: 'Added' });
    const company = [{ id: 1, name: 'Company' }];
    render(
      <ActionForm action={action} button="Add" clear>
        <UserFields brands={company} suppliers={company} />
      </ActionForm>,
    );
    const type = () => screen.getByLabelText<HTMLSelectElement>('User type');
    fireEvent.change(type(), { target: { value: 'supplier' } });
    for (const round of [1, 2]) {
      fireEvent.change(field(), { target: { value: 'Kim' } });
      fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'kim@test.example' } });
      fireEvent.change(screen.getAllByRole('combobox')[1]!, { target: { value: '1' } });
      fireEvent.click(screen.getByRole('button'));
      await waitFor(() => expect(action).toHaveBeenCalledTimes(round));
      await waitFor(() => expect(type().value).toBe('brand'));
      expect(screen.getByLabelText('Brand')).toBeTruthy();
      expect(screen.queryByLabelText('Supplier')).toBeNull();
    }
    expect(action.mock.calls.map(([, form]) => form.get('userType'))).toEqual([
      'supplier',
      'brand',
    ]);
  });

  it('shows a one-time link, ready to copy [L3]', async () => {
    show(async () => ({ done: 'Added', link: 'https://lederlink.example/x' }));
    send('Kim');
    const link = await screen.findByLabelText<HTMLInputElement>(/Copy this link now/);
    expect(link.value).toBe('https://lederlink.example/x');
    fireEvent.focus(link);
    expect(link.selectionEnd! - link.selectionStart!).toBe(link.value.length);
  });
});

describe('user fields [A1]', () => {
  const brands = [{ id: 1, name: 'Nord' }];
  const suppliers = [{ id: 2, name: 'Chennai' }];
  const choose = (value: string) =>
    fireEvent.change(screen.getByLabelText('User type'), { target: { value } });

  it('asks for the company that fits the user type', () => {
    render(<UserFields brands={brands} suppliers={suppliers} />);
    expect(screen.getByLabelText<HTMLSelectElement>('Brand').value).toBe('');
    expect(screen.getByRole('option', { name: 'Nord' })).toBeTruthy();
    choose('supplier');
    expect(screen.queryByLabelText('Brand')).toBeNull();
    expect(screen.getByLabelText<HTMLSelectElement>('Supplier').name).toBe('supplierId');
    expect(screen.getByRole('option', { name: 'Chennai' })).toBeTruthy();
    for (const staff of ['admin', 'operations']) {
      choose(staff);
      expect(screen.getAllByRole('combobox')).toHaveLength(1);
    }
  });

  it('starts with the current values', () => {
    const user = { name: 'Kim', email: 'kim@test.example', brandId: null, supplierId: 2 };
    render(<UserFields {...{ brands, suppliers }} user={{ ...user, userType: 'supplier' }} />);
    expect(field().value).toBe('Kim');
    expect(screen.getByLabelText<HTMLInputElement>('Email').value).toBe('kim@test.example');
    expect(screen.getByLabelText<HTMLSelectElement>('Supplier').value).toBe('2');
  });
});

it('the navigation marks the current page', () => {
  render(
    <PortalNav
      pages={[
        { href: '/portal/orders', name: 'Orders' },
        { href: '/portal/users', name: 'Users' },
      ]}
    />,
  );
  expect(screen.getByRole('link', { name: 'Users' }).getAttribute('aria-current')).toBe('page');
  expect(screen.getByRole('link', { name: 'Orders' }).hasAttribute('aria-current')).toBe(false);
});
