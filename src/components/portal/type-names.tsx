import type { UserType } from '@/domain/access';

export const TYPE_NAMES: Record<UserType, string> = {
  admin: 'Lederlink admin',
  operations: 'Lederlink operations',
  supplier: 'Supplier',
  brand: 'Brand',
};
