const EURO = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR' });
const WHOLE_EURO = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
});
const NUMBER = new Intl.NumberFormat('en-GB');
const DAY = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

export const euros = (cents: number) => EURO.format(cents / 100);
export const wholeEuros = (cents: number) => WHOLE_EURO.format(cents / 100);
export const wholeNumber = (value: number) => NUMBER.format(value);
/** Turns "2026-12-27" into "27 December 2026". */
export const longDate = (isoDate: string) => DAY.format(new Date(`${isoDate}T00:00:00Z`));

const SHORT_DAY = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
/** Turns "2026-12-27" into "27 Dec 2026". */
export const shortDate = (isoDate: string) => SHORT_DAY.format(new Date(`${isoDate}T00:00:00Z`));
export const count = (number: number, word: string) =>
  `${NUMBER.format(number)} ${word}${number === 1 ? '' : 's'}`;

const MOMENT = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Berlin',
});
export const berlinTime = (moment: Date) => MOMENT.format(moment);

/** Reads a number from a web address. Anything else gives undefined, which means "not found". */
export const readId = (text: string | undefined) =>
  text !== undefined && /^[1-9]\d{0,8}$/.test(text) ? Number(text) : undefined;

/** Reads what a visitor typed. Empty, unreadable or out of range gives undefined, never a guess. */
export function readNumber(text: string, lowest: number, highest: number): number | undefined {
  const value = text.trim() === '' ? NaN : Number(text);
  return value >= lowest && value <= highest ? value : undefined;
}
