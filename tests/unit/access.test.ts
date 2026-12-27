import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACCESS, type Action, may, reach, USER_TYPES } from '@/domain/access';
import { allow, NotAllowed } from '@/server/access/allow';

/** The table people read in the requirements. */
const written = readFileSync('docs/1-requirements.md', 'utf8')
  .split('| Action | Admin | Operations | Supplier | Brand |\n')[1]!
  .split('\n\n')[0]!
  .split('\n')
  .slice(1)
  .map((row) =>
    row
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim()),
  );

const meaning = (cell: string) =>
  cell === 'No' ? 'no' : cell === 'All' || cell === 'Yes' ? 'all' : 'own';

describe('access by user type [A1, A2]', () => {
  const actions = Object.keys(ACCESS) as Action[];

  it('covers every row of the table in the requirements', () => {
    expect(written.length).toBe(15);
    expect(actions.length).toBe(written.length);
  });

  it.each(actions.map((action, row) => [action, row] as const))(
    '%s follows the written table',
    (action, row) => {
      const cells = written[row]!.slice(1).map(meaning);
      expect(USER_TYPES.map((type) => reach(type, action))).toEqual(cells);
      USER_TYPES.forEach((userType, column) => {
        const user = { id: 1, name: 'Test', userType, brandId: null, supplierId: null };
        expect(may(userType, action)).toBe(cells[column] !== 'no');
        if (cells[column] === 'no') expect(() => allow(user, action)).toThrow(NotAllowed);
        else expect(allow(user, action)).toBe(cells[column]);
      });
    },
  );
});
