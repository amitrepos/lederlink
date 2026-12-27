import { expect, it } from 'vitest';
import { changes } from '@/domain/history';

it('puts changes into words [U5]', () => {
  const before = { name: 'Kim', userType: 'brand', brandId: 1, active: true };
  expect(changes(before, { ...before, userType: 'admin', brandId: null, active: false })).toEqual([
    'user type: brand to admin',
    'brand id: 1 to none',
    'switched off',
  ]);
  expect(changes(null, { name: 'Kim', contactName: '', brandId: null, active: false })).toEqual([
    'name: Kim',
    'switched off',
  ]);
  expect(changes({ contactName: '' }, { contactName: 'Kim' })).toEqual([
    'contact name: none to Kim',
  ]);
  expect(changes({}, { name: 'Kim' })).toEqual(['name: none to Kim']);
  expect(changes({ active: false }, { active: true })).toEqual(['switched on']);
  expect(changes(null, { id: 7, name: 'Kim', active: true })).toEqual(['name: Kim']);
  expect(changes(null, null)).toEqual([]);
});
