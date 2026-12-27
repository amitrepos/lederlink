import type { Metadata } from 'next';
import Link from 'next/link';
import { createUserAction } from '@/app/actions';
import { ActionForm } from '@/components/portal/action-form';
import { TYPE_NAMES } from '@/components/portal/type-names';
import { UserFields } from '@/components/portal/user-fields';
import { listCompanies } from '@/server/companies';
import { requireUserWho } from '@/server/session';
import { type ListedUser, listUsers } from '@/server/users';

export const metadata: Metadata = { title: 'Users' };

function status({ disabledAt, hasPassword }: ListedUser) {
  if (disabledAt) return 'Disabled';
  return hasPassword ? 'Active' : 'Invited';
}

export default async function UsersPage() {
  const admin = await requireUserWho('manageUsers');
  const [users, companies] = await Promise.all([listUsers(admin), listCompanies(admin)]);
  const active = ({ active }: { active: boolean }) => active;
  return (
    <>
      <h1>Users</h1>
      <p className="sub">Only people listed here can log in.</p>
      <section className="panel">
        <h2>Add a user</h2>
        <ActionForm action={createUserAction} button="Add user" clear>
          <UserFields
            brands={companies.brands.filter(active)}
            suppliers={companies.suppliers.filter(active)}
          />
        </ActionForm>
      </section>
      <section className="panel">
        <h2>All users</h2>
        <table className="stacked">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Email</th>
              <th scope="col">User type</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id}>
                <th scope="row">
                  <Link href={`/portal/users/${user.id}`}>{user.name}</Link>
                </th>
                <td>{user.email}</td>
                <td>
                  {[TYPE_NAMES[user.userType], user.brand ?? user.supplier]
                    .filter(Boolean)
                    .join(', ')}
                </td>
                <td>{status(user)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
