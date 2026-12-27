import { describe, expect, it, vi } from 'vitest';
import {
  addDays,
  byUrgency,
  daysBetween,
  mentions,
  progress,
  summary,
  todayInBerlin,
} from '@/domain/progress';

const stage = (plannedDate: string, completedOn: string | null = null) => ({
  name: plannedDate,
  plannedDate,
  completedOn,
});
/** Planned for 1, 11 and 21 March. The first is done, by default on time. */
const order = (firstDone: string | null = '2026-03-01') => [
  stage('2026-03-01', firstDone),
  stage('2026-03-11'),
  stage('2026-03-21'),
];

describe('dates', () => {
  it('counts whole days, across months, leap years and the change to summer time', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysBetween('2026-03-30', '2026-03-28')).toBe(-2);
  });

  it('takes the day from Berlin', () => {
    vi.useFakeTimers({ now: new Date('2026-12-27T23:30:00Z') });
    expect(todayInBerlin()).toBe('2026-12-28');
    vi.setSystemTime(new Date('2026-06-30T21:59:00Z'));
    expect(todayInBerlin()).toBe('2026-06-30');
    vi.useRealTimers();
  });
});

describe('status [O5]', () => {
  it.each([
    ['2026-03-05', 'on track', 0],
    ['2026-03-11', 'on track', 0],
    ['2026-03-12', 'at risk', 1],
    ['2026-03-16', 'at risk', 5],
    ['2026-03-17', 'late', 6],
  ])('on %s it is %s', (today, status, delay) => {
    expect(progress(order(), today)).toMatchObject({ status, delay, done: 1 });
  });

  it.each([
    ['2026-03-04', 'at risk', 3],
    ['2026-03-07', 'late', 6],
    ['2026-02-25', 'on track', 0],
  ])('a stage finished on %s carries its delay on', (done, status, delay) => {
    expect(progress(order(done), '2026-03-08')).toMatchObject({ status, delay });
  });

  it('counts the larger delay', () => {
    expect(progress(order('2026-03-04'), '2026-03-19').delay).toBe(8);
    expect(progress(order('2026-03-10'), '2026-03-12').delay).toBe(9);
  });

  it('moves the expected dates by the delay, but never the finished ones [U4]', () => {
    const stages = order('2026-03-04');
    const { expected, shipping, next } = progress(stages, '2026-03-05');
    expect(stages.map(expected)).toEqual(['2026-03-04', '2026-03-14', '2026-03-24']);
    expect(shipping).toBe('2026-03-24');
    expect(next).toBe(stages[1]);
  });

  it('an order starts at its first stage', () => {
    expect(progress(order(null), '2026-03-03')).toMatchObject({ done: 0, delay: 2 });
  });

  it('is shipped when the last stage is complete, however late', () => {
    const stages = [stage('2026-03-01', '2026-03-01'), stage('2026-03-11', '2026-03-31')];
    expect(progress(stages, '2026-12-31')).toMatchObject({
      status: 'shipped',
      next: undefined,
      shipping: '2026-03-31',
    });
  });

  it('sorts and counts by urgency', () => {
    const list = [
      { status: 'shipped', delay: 9 },
      { status: 'at risk', delay: 1 },
      { status: 'late', delay: 6 },
      { status: 'on track', delay: 0 },
      { status: 'late', delay: 8 },
    ] as const;
    const sorted = list.toSorted(byUrgency);
    expect(sorted.map(({ delay }) => delay)).toEqual([8, 6, 1, 0, 9]);
    expect(summary(sorted.map(({ status }) => status))).toBe(
      '2 late, 1 at risk, 1 on track, 1 shipped',
    );
    expect(summary([])).toBe('');
  });
});

it.each([
  ['Made by Factory Chennai 1.', true],
  ['made at FACTORY  CHENNAI-1, today', true],
  // Rather one false alarm than missing "Factory Chennai 1, 200 pieces".
  ['Factory Chennai 12', true],
  ['Factory Chennai 1, 200 pieces', true],
  ['The Chennai team', false],
  ['Müller & Söhne cut it', true],
  ['', false],
])('"%s" contains a company name: %s [P2, P4]', (text, found) => {
  expect(mentions(text, ['Factory Chennai 1', 'müller & söhne', '...'])).toBe(found);
});

it.each([
  ['Cut at Ha\u0300 Nội Leather', true],
  ['Cut at Ha Noi Leather', true],
  ['Cut at Hà\u200b Nội\u00ad Leather', true],
  ['Cut at Hà N\u200bội Leather', true],
  ['Cut at HaNoiLeather today', true],
  ['Cut at H à N ộ i Leather', true],
  ['Ｈａ Ｎｏｉ Ｌｅａｔｈｅｒ', true],
  ['Da Nang tannery', true],
  ['Leather for Ha Noi', false],
  ['Leather at Ha Noi', false],
  ['atHanoi Leathers', true],
  ['Hаnоi Lеаther', true],
  ['ΗΑNΟI LΕΑΤΗΕR', true],
])('sees through hidden characters, accents and spaces in %j: %s', (text, found) => {
  expect(mentions(text, ['Hà Nội Leather', 'Đà Nẵng Tannery'])).toBe(found);
});

it.each([
  ['Bag for Nord.', true],
  ['Bag for n o r d', true],
  ['Nordic bag', false],
  ['No rdx', false],
  ['No', false],
  ['', false],
])('a short name counts only as whole words in %j: %s', (text, found) => {
  expect(mentions(text, ['Nord'])).toBe(found);
});

it('is quick, also for a text made to be slow', () => {
  const started = performance.now();
  // One character that turns into several words.
  expect(mentions('\ufdfa'.repeat(500), ['Nord', 'Factory Hanoi 1'])).toBe(false);
  expect(performance.now() - started).toBeLessThan(1000);
});
