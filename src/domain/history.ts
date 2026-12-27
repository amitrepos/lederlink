type Values = Record<string, unknown> | null;

// "userType" becomes "user type", and an empty value is shown as "none".
const words = (field: string) => field.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`);
const show = (value: unknown) =>
  value === null || value === undefined || value === '' ? 'none' : String(value);

/** What changed, in words. A new entry has only new values. */
export function changes(before: Values, after: Values): string[] {
  if (!after) return [];
  return Object.entries(after).flatMap(([field, value]) => {
    if (field === 'id') return [];
    if (field === 'active') {
      // New entries are switched on, so only the exception is worth a line.
      return value === (before?.active ?? true) ? [] : value ? 'switched on' : 'switched off';
    }
    if (!before) return show(value) === 'none' ? [] : `${words(field)}: ${show(value)}`;
    return before[field] === value
      ? []
      : `${words(field)}: ${show(before[field])} to ${show(value)}`;
  });
}
