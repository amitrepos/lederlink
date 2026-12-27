import { type Action, reach, type Reach, type UserType } from '@/domain/access';

/** The logged-in person. Always read from the session, never from a form or address [P1]. */
export type SessionUser = {
  id: number;
  name: string;
  userType: UserType;
  brandId: number | null;
  supplierId: number | null;
};

export class NotAllowed extends Error {}

/** Stops with an error unless this user may do this [A2]. */
export function allow(user: SessionUser, action: Action): Exclude<Reach, 'no'> {
  const allowed = reach(user.userType, action);
  if (allowed === 'no') throw new NotAllowed(`${user.userType} may not ${action}`);
  return allowed;
}
