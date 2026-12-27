// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { StageList } from '@/components/portal/stage-list';

const stages = [
  { name: 'Cutting', plannedDay: 5 },
  { name: 'Stitching', plannedDay: 9 },
];
let form: HTMLFormElement;
beforeEach(() => {
  render(
    <form aria-label="stages">
      <StageList stages={stages} />
    </form>,
  );
  form = screen.getByRole('form');
});
afterEach(cleanup);

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
/** What would be sent, in this order. */
const sent = () => {
  const data = new FormData(form);
  return data.getAll('name').map((name, i) => `${String(name)} ${String(data.getAll('day')[i])}`);
};
const focused = () => (document.activeElement as HTMLInputElement).value;
const type = (label: string, index: number, value: string) =>
  fireEvent.change(screen.getAllByLabelText(label)[index]!, { target: { value } });

it('renames, moves, adds and removes stages [O2]', () => {
  expect(sent()).toEqual(['Cutting 5', 'Stitching 9']);
  type('Name', 0, 'Clicking');
  type('Day', 1, '12');
  expect(sent()).toEqual(['Clicking 5', 'Stitching 12']);
  press('Move up Stitching');
  expect(sent(), 'the days stay in place').toEqual(['Stitching 5', 'Clicking 12']);
  expect(focused()).toBe('Stitching');
  press('Add a stage');
  expect(sent()).toEqual(['Stitching 5', 'Clicking 12', ' 12']);
  expect(focused()).toBe('');
  press('Move up stage 3');
  type('Name', 1, 'Packing');
  expect(sent()).toEqual(['Stitching 5', 'Packing 12', 'Clicking 12']);
  press('Remove Stitching');
  expect(sent()).toEqual(['Packing 12', 'Clicking 12']);
  expect(focused()).toBe('Packing');
  press('Remove Clicking');
  expect(focused(), 'the last one is gone').toBe('Packing');
});

it('the first stage cannot move up, and an empty list can be filled again', () => {
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Move up Cutting' }).disabled).toBe(
    true,
  );
  press('Remove Cutting');
  press('Remove Stitching');
  expect(document.activeElement?.textContent).toBe('Add a stage');
  press('Add a stage');
  expect(sent()).toEqual([' 0']);
});
