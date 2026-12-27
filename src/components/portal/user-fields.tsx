'use client';

import { useState } from 'react';
import { USER_TYPES, type UserType } from '@/domain/access';
import { TYPE_NAMES } from './type-names';

type Company = { id: number; name: string };
type Props = {
  brands: Company[];
  suppliers: Company[];
  user?: {
    name: string;
    email: string;
    userType: UserType;
    brandId: number | null;
    supplierId: number | null;
  };
};

export function UserFields({ brands, suppliers, user }: Props) {
  const [userType, setUserType] = useState<UserType>(user?.userType ?? 'brand');
  const choice = {
    brand: { label: 'Brand', name: 'brandId', companies: brands, current: user?.brandId },
    supplier: {
      label: 'Supplier',
      name: 'supplierId',
      companies: suppliers,
      current: user?.supplierId,
    },
    admin: undefined,
    operations: undefined,
  }[userType];

  return (
    <>
      <label>
        Name
        <input name="name" required maxLength={100} defaultValue={user?.name} autoComplete="off" />
      </label>
      <label>
        Email
        <input
          name="email"
          type="email"
          required
          maxLength={200}
          defaultValue={user?.email}
          autoComplete="off"
        />
      </label>
      <label>
        User type
        <select
          name="userType"
          value={userType}
          onChange={(event) => setUserType(event.target.value as UserType)}
        >
          {USER_TYPES.map((type) => (
            <option key={type} value={type}>
              {TYPE_NAMES[type]}
            </option>
          ))}
        </select>
      </label>
      {choice && (
        <label key={choice.name}>
          {choice.label}
          <select name={choice.name} required defaultValue={choice.current ?? ''}>
            <option value="">Choose</option>
            {choice.companies.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}
