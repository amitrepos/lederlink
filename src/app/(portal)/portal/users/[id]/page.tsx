import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { newLinkAction, setDisabledAction, updateUserAction } from '@/app/actions';
import { ActionForm } from '@/components/portal/action-form';
import { UserFields } from '@/components/portal/user-fields';
import { readId } from '@/domain/format';
import { listCompanies } from '@/server/companies';
import { requireUserWho } from '@/server/session';
import { findUser } from '@/server/users';

export const metadata: Metadata = { title: 'User' };

type Props = { params: Promise<{ id: string }> };

export default async function UserPage({ params }: Props) {
  const admin = await requireUserWho('manageUsers');
  const id = readId((await params).id);
  const user = id && (await findUser(admin, id));
  if (!user) notFound();
  const companies = await listCompanies(admin);
  const disabled = user.disabledAt !== null;
  return (
    <>
      <p className="back">
        <Link href="/portal/users">All users</Link>
      </p>
      <h1>{user.name}</h1>
      <section className="panel">
        <h2>Details</h2>
        <ActionForm action={updateUserAction.bind(null, user.id)} button="Save">
          <UserFields {...companies} user={user} />
        </ActionForm>
      </section>
      {!disabled && (
        <section className="panel">
          <h2>{user.hasPassword ? 'Forgotten password' : 'Invitation'}</h2>
          <p>
            {user.hasPassword
              ? 'Make a link with which this person can choose a new password.'
              : 'This person has not chosen a password yet. Make a new link if the first one is lost or too old.'}
          </p>
          <ActionForm action={newLinkAction.bind(null, user.id)} button="Make a new link" outline />
        </section>
      )}
      <section className="panel">
        <h2>{disabled ? 'This account is disabled' : 'Disable this account'}</h2>
        <p>
          {disabled
            ? 'This person cannot log in.'
            : 'This person is logged out at once and cannot log in again. You can undo this later.'}
        </p>
        <ActionForm
          action={setDisabledAction.bind(null, user.id, !disabled)}
          button={disabled ? 'Enable account' : 'Disable account'}
          outline
        />
      </section>
    </>
  );
}
