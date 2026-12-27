// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Simulator } from '@/components/economics/simulator';
import { COUNTRIES } from '@/domain/landed-cost';
import type { SimProduct } from '@/server/duty-rates';

const product = (
  id: number,
  name: string,
  price: number,
  freight: number,
  china: number,
  india: number,
): SimProduct => ({
  id,
  name,
  customsCode: '6403999600',
  defaultPrice: price,
  defaultFreight: freight,
  rates: COUNTRIES.map((country, index) => ({
    id: index + 1,
    country,
    rateToday: country === 'China' ? china : country === 'India' ? india : 0,
    rateWithDeal: country === 'China' ? china : 0,
    reason: `Reason for ${country}`,
    sources: [
      { name: 'Official rate', url: `https://source.example/${country}` },
      { name: 'Agreement', url: `https://agreement.example/${country}` },
    ],
    checkedOn: country === 'Vietnam' ? null : '2026-12-27',
  })),
});

beforeEach(() => {
  render(
    <Simulator
      products={[product(1, 'Shoes', 32, 2.2, 8, 4.5), product(2, 'Bag', 45, 2.5, 3, 0)]}
    />,
  );
});
afterEach(cleanup);

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const result = () => document.querySelector('.answer h2')!.textContent;
const detail = () => document.querySelector('.breakdown p')!.textContent;
const bar = (country: string) =>
  [...document.querySelectorAll('.bars li')].find((row) => row.textContent!.startsWith(country))!;

describe('simulator', () => {
  it('starts with today’s rates [S5]', () => {
    expect(result()).toBe('India lands €1.20 per unit below China');
    expect(detail()).toBe(
      'That is €1,197 on 1,000 units, with duty rounded once for the whole order. Lower than India: Vietnam, Bangladesh, Pakistan.',
    );
    expect(bar('China').textContent).toBe('ChinaDuty 8%, €2.74 per unit€36.94');
    expect(screen.getByRole('button', { name: 'Today' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('switches to the rates with the deal and back', () => {
    press('With EU-India deal');
    expect(result()).toBe('India lands €2.74 per unit below China');
    expect(detail()).toContain('Level with India: Vietnam, Bangladesh, Pakistan.');
    press('Today');
    expect(result()).toBe('India lands €1.20 per unit below China');
  });

  it('starts fresh with the prices of another product [S2]', () => {
    type('Production cost per unit (€)', '99');
    fireEvent.change(screen.getByLabelText('Product'), { target: { value: '2' } });
    expect(screen.getByLabelText<HTMLInputElement>('Production cost per unit (€)').value).toBe(
      '45',
    );
    expect(
      screen.getByLabelText<HTMLInputElement>('Freight and insurance per unit (€)').value,
    ).toBe('2.5');
    expect(result()).toBe('India lands €1.43 per unit below China');
  });

  it('accepts a cost per country [S4]', () => {
    fireEvent.click(screen.getByLabelText('Same production cost in every country'));
    for (const country of COUNTRIES) {
      expect(screen.getByLabelText<HTMLInputElement>(`${country}, cost per unit (€)`).value).toBe(
        '32',
      );
    }
    type('China, cost per unit (€)', '20');
    expect(result()).toBe('India lands €11.76 per unit above China');
    expect(detail()).toContain('That is €11,763 on 1,000 units');
    expect(bar('India').textContent).toContain('€35.74');
    fireEvent.click(screen.getByLabelText('Same production cost in every country'));
    expect(result()).toBe('India lands €1.20 per unit below China');
  });

  it('keeps a typed cost when switching to a cost per country', () => {
    type('Production cost per unit (€)', '50');
    fireEvent.click(screen.getByLabelText('Same production cost in every country'));
    expect(screen.getByLabelText<HTMLInputElement>('India, cost per unit (€)').value).toBe('50');
    expect(result()).toBe('India lands €1.83 per unit below China');
  });

  it('uses the freight and quantity', () => {
    type('Freight and insurance per unit (€)', '0');
    expect(bar('Pakistan').textContent).toContain('€32.00');
    type('Quantity', '1');
    // One unit: the order total is the unit price, so nothing needs explaining.
    expect(detail()).toBe(
      'That is €1 on 1 units. Lower than India: Vietnam, Bangladesh, Pakistan.',
    );
  });

  it('works with a cost of zero', () => {
    type('Production cost per unit (€)', '0');
    type('Freight and insurance per unit (€)', '0');
    expect(result()).toBe('India and China land at the same cost');
    expect(detail()).toBe('Level with India: Vietnam, Bangladesh, Pakistan. ');
    expect(document.body.innerHTML).not.toMatch(/NaN|Infinity/);
  });

  it.each([
    ['Production cost per unit (€)', '', 'Enter a cost from 0 to 100,000'],
    ['Production cost per unit (€)', '-1', 'Enter a cost from 0 to 100,000'],
    ['Freight and insurance per unit (€)', '', 'Enter a cost from 0 to 100,000'],
    ['Quantity', '', 'Enter a whole number from 1 to 1,000,000'],
    ['Quantity', '10.5', 'Enter a whole number from 1 to 1,000,000'],
    ['Quantity', '5000000', 'Enter a whole number from 1 to 1,000,000'],
  ])('%s "%s": explains the problem and compares nothing', (label, value, problem) => {
    type(label, value);
    const field = screen.getByLabelText(label);
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(field.getAttribute('aria-describedby')!)!.textContent).toBe(
      problem,
    );
    expect(result()).toBe('Complete the marked fields to see the comparison');
    expect(document.querySelector('.bars')).toBeNull();
    type(label, '5');
    expect(field.getAttribute('aria-invalid')).toBe('false');
    expect(field.hasAttribute('aria-describedby')).toBe(false);
    expect(document.querySelector('.bars')).toBeTruthy();
  });

  it('needs the cost of every country', () => {
    fireEvent.click(screen.getByLabelText('Same production cost in every country'));
    type('Pakistan, cost per unit (€)', '');
    expect(result()).toBe('Complete the marked fields to see the comparison');
  });

  it('draws the dearest country at full width', () => {
    const width = (country: string) =>
      [...bar(country).querySelectorAll<HTMLElement>('.track i')].reduce(
        (sum, part) => sum + parseFloat(part.style.width),
        0,
      );
    expect(width('China')).toBeCloseTo(100, 1);
    expect(width('Vietnam')).toBeCloseTo((34.2 / 36.94) * 100, 1);
  });

  it('shows reason, source and check date for each rate [S6]', () => {
    const cells = (row: HTMLElement) => [...row.children].map((cell) => cell.textContent);
    const [head, india] = screen.getAllByRole('row');
    expect(cells(head!)).toEqual([
      'Shoes',
      'Today',
      'With deal',
      'Checked',
      'Why this rate',
      'Links',
    ]);
    expect(cells(india!).slice(0, 5)).toEqual([
      'India',
      '4.5%',
      '0%',
      '27 December 2026',
      'Reason for India',
    ]);
    const links = within(india!).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://source.example/India',
      'https://agreement.example/India',
    ]);
  });

  it('never calls an unchecked rate checked [S7]', () => {
    const row = screen.getByRole('row', { name: /^Vietnam/ });
    expect(row.textContent).toContain('Changed, not checked yet');
    expect(row.textContent).not.toContain('2026');
  });

  it('does not reload the page on Enter', () => {
    expect(fireEvent.submit(document.querySelector('form')!)).toBe(false);
  });
});
