import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { CompanyForm } from '@/components/portal/company-form';
import { listCompanies } from '@/server/companies';
import { requireUserWho } from '@/server/session';

export const metadata: Metadata = { title: 'Brands and suppliers' };

type EntryProps = { name: string; place: string; active: boolean; children: ReactNode };

const Entry = ({ name, place, active, children }: EntryProps) => (
  <details>
    <summary>
      <b>{name}</b> {place}
      {!active && <span className="problem"> Switched off</span>}
    </summary>
    {children}
  </details>
);

const Add = ({ what, children }: { what: string; children: ReactNode }) => (
  <details className="add">
    <summary>Add a {what}</summary>
    {children}
  </details>
);

export default async function CompaniesPage() {
  const { brands, suppliers } = await listCompanies(await requireUserWho('manageCompanies'));
  return (
    <>
      <h1>Brands and suppliers</h1>
      <p className="sub">Open an entry to change it. Brands never see factory names.</p>
      <section className="panel">
        <h2>Brands</h2>
        {brands.map((brand) => (
          <Entry key={brand.id} name={brand.name} place={brand.country} active={brand.active}>
            <CompanyForm kind="brand" company={brand} />
          </Entry>
        ))}
        <Add what="brand">
          <CompanyForm kind="brand" />
        </Add>
      </section>
      <section className="panel">
        <h2>Suppliers and their factories</h2>
        {suppliers.map(({ factories, ...supplier }) => (
          <Entry
            key={supplier.id}
            name={supplier.name}
            place={supplier.country}
            active={supplier.active}
          >
            <CompanyForm kind="supplier" company={supplier} />
            <h3>Factories of {supplier.name}</h3>
            {factories.map((factory) => (
              <Entry
                key={factory.id}
                name={factory.name}
                place={`${factory.city}, ${factory.country}`}
                active={factory.active}
              >
                <CompanyForm kind="factory" company={factory} supplierId={supplier.id} />
              </Entry>
            ))}
            <Add what="factory">
              <CompanyForm kind="factory" supplierId={supplier.id} />
            </Add>
          </Entry>
        ))}
        <Add what="supplier">
          <CompanyForm kind="supplier" />
        </Add>
      </section>
    </>
  );
}
