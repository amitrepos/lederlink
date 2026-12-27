import type { Metadata } from 'next';
import Link from 'next/link';
import { berlinTime, readId } from '@/domain/format';
import { changes } from '@/domain/history';
import { listCompanies } from '@/server/companies';
import { HISTORY_PAGE, listHistory } from '@/server/history';
import { requireUserWho } from '@/server/session';

export const metadata: Metadata = { title: 'Activity' };

type Props = { searchParams: Promise<{ before?: string | string[] }> };

export default async function HistoryPage({ searchParams }: Props) {
  const admin = await requireUserWho('seeHistory');
  const entries = await listHistory(admin, readId(String((await searchParams).before)));
  const { brands, suppliers } = await listCompanies(admin);
  const factories = suppliers.flatMap((supplier) => supplier.factories);
  const nameIn = (list: { id: number; name: string }[], id: unknown) =>
    list.find((company) => company.id === id)?.name;
  /** Shows the name of a company instead of its number. */
  const named = (values: Record<string, unknown> | null) => {
    if (!values) return null;
    const { brandId, supplierId, factoryId, ...rest } = values;
    return {
      ...rest,
      brand: nameIn(brands, brandId),
      supplier: nameIn(suppliers, supplierId),
      factory: nameIn(factories, factoryId),
    };
  };
  return (
    <>
      <h1>Activity</h1>
      <p className="sub">Who changed what, newest first. Entries cannot be changed or removed.</p>
      {entries.length === 0 && (
        <p>No activity yet. Changes to users, brands and suppliers appear here.</p>
      )}
      {entries.length > 0 && (
        <ul className="panel history">
          {entries.map(({ id, who, action, before, after, createdAt }) => (
            <li key={id}>
              <b>{action}</b>
              <small>
                {who ?? 'The server'}, {berlinTime(createdAt)} in Berlin
              </small>
              {changes(named(before), named(after)).map((change) => (
                <small key={change}>{change}</small>
              ))}
            </li>
          ))}
        </ul>
      )}
      {entries.length === HISTORY_PAGE && (
        <Link className="button outline" href={`/portal/history?before=${entries.at(-1)!.id}`}>
          Show older entries
        </Link>
      )}
    </>
  );
}
