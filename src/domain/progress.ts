const DAY = 86_400_000;
const time = (isoDate: string) => Date.parse(`${isoDate}T00:00:00Z`);

export const addDays = (isoDate: string, days: number) =>
  new Date(time(isoDate) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => (time(to) - time(from)) / DAY;

// Swedish dates are written 2026-12-27, which is the form we store.
const BERLIN = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });
export const todayInBerlin = (now = new Date()) => BERLIN.format(now);

export type Stage = { name: string; plannedDate: string; completedOn: string | null };
export type Status = 'late' | 'at risk' | 'on track' | 'shipped';

const MOST_DAYS_AT_RISK = 5;
export const statusFor = (daysLate: number): Status =>
  daysLate > MOST_DAYS_AT_RISK ? 'late' : daysLate > 0 ? 'at risk' : 'on track';

/**
 * Where an order stands today [O5]. Stages are completed in order. It is late by the delay of the
 * last finished stage, or by how long the next one is overdue, whichever is more.
 */
export function progress<S extends Stage>(stages: S[], today: string) {
  const done = stages.filter((stage) => stage.completedOn !== null).length;
  const next = stages[done];
  const last = stages[done - 1];
  const lastDelay = last ? daysBetween(last.plannedDate, last.completedOn!) : 0;
  const delay = Math.max(0, lastDelay, next ? daysBetween(next.plannedDate, today) : 0);
  const status = next ? statusFor(delay) : 'shipped';
  /** The real date for finished stages. For others, the plan plus the present delay [U4]. */
  const expected = (stage: Stage) => stage.completedOn ?? addDays(stage.plannedDate, delay);
  return { status, delay, done, next, expected, shipping: expected(stages.at(-1)!) };
}

const URGENCY: Status[] = ['late', 'at risk', 'on track', 'shipped'];
/** The most urgent first. */
export const byUrgency = (
  a: { status: Status; delay: number },
  b: { status: Status; delay: number },
) => URGENCY.indexOf(a.status) - URGENCY.indexOf(b.status) || b.delay - a.delay;

/** For example "1 late, 3 on track". */
export const summary = (statuses: Status[]) =>
  URGENCY.map((status) => ({ status, count: statuses.filter((item) => item === status).length }))
    .filter(({ count }) => count > 0)
    .map(({ status, count }) => `${count} ${status}`)
    .join(', ');

/** Letters from other alphabets that look like ours, as pairs: the lookalike, then the letter. */
const LOOKALIKES = new Map(
  (
    'аa вb еe нh іi јj кk мm оo рp сc ѕs тt уy хx һh ԁd ԛq ԝw ' +
    'αa βb γy εe ζz ηh ιi κk μm νv οo ρp τt υu χx ıi łl øo đd'
  )
    .split(' ')
    .map((pair) => [pair[0]!, pair[1]!]),
);
/** Without what a reader does not notice: accents, invisible characters and lookalikes. */
const wordsOf = (text: string) =>
  [
    ...text
      .normalize('NFKD')
      .replace(/[\p{M}\p{Default_Ignorable_Code_Point}]/gu, '')
      .toLowerCase(),
  ]
    .map((letter) => LOOKALIKES.get(letter) ?? letter)
    .join('')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

const LONG_NAME = 6;
/** Long names are found anywhere, even inside a word. Short ones only as whole words. */
function contains(words: string[], name: string) {
  if (name.length >= LONG_NAME) return words.join('').includes(name);
  return words.some((word, start) => {
    let joined = word;
    // Stops at the length of the name, so a very long text cannot keep the server busy.
    for (let next = start + 1; joined.length < name.length && next < words.length; next++)
      joined += words[next];
    return joined === name;
  });
}
/** True when a text contains one of the names, whatever the capitals and punctuation [P2, P4]. */
export const mentions = (text: string, names: string[]) =>
  names.some((name) => contains(wordsOf(text), wordsOf(name).join('')));
